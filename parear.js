import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  garantirEnv,
  carregarConfig,
  salvarConfig,
  sincronizarConfigNoEnv,
} from './config.js';
import { conectar, esperar, log } from './whatsapp.js';

process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const { criadoAgora } = await garantirEnv();
if (criadoAgora) {
  log('Arquivo .env não encontrado; criado automaticamente com permissão 0600.');
}

const conexao = await conectar({ permitirQR: true });
log('Conectado! Aguardando a sincronização inicial...');
await esperar(15_000);

const grupos = Object.values(await conexao.sock.groupFetchAllParticipating())
  .sort((a, b) => a.subject.localeCompare(b.subject, 'pt-BR'));

const config = await carregarConfig({ migrarSeAusente: true });
config.gruposDisponiveis = grupos.map((g) => ({ id: g.id, nome: g.subject }));
await salvarConfig(config);
await sincronizarConfigNoEnv(config);

console.log('\nGrupos desta conta:\n');
for (const grupo of grupos) {
  console.log(`${grupo.id}   ${grupo.subject}`);
}

console.log('\nDica: rode "npm run painel" para selecionar os grupos por checkbox e configurar sua chave de API (com tutorial passo a passo para o Gemini).');

conexao.fechar();
setTimeout(() => process.exit(0), 2000);
