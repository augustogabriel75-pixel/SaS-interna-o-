/** Rede de segurança: a cada 5 minutos emite o que ficou na fila (internet caiu, SEFAZ fora do ar, aba fechada) */
import { ambientePadrao, processarNotas } from '../lib/processar';

export default async () => {
  await processarNotas(ambientePadrao(), 10);
};

export const config = { schedule: '*/5 * * * *' };
