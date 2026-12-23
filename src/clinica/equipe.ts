import { permissoesPadrao, type Papel, type Permissao, type PermissoesMarcadas } from '../auth';

/** Cargos da clínica. Cada um já vem com o nível de acesso e as permissões mais comuns, que podem ser mudadas por pessoa. */
export const CARGOS: Record<string, { r: string; papel: Papel; muda?: PermissoesMarcadas }> = {
  gerente: { r: 'Administrador(a) / Gerente', papel: 'admin' },
  veterinario: { r: 'Médico(a)-veterinário(a)', papel: 'veterinario' },
  recepcao: { r: 'Recepcionista', papel: 'recepcao' },
  atendente: { r: 'Atendente', papel: 'recepcao', muda: { estoque: false } },
  enfermeiro: { r: 'Enfermeiro(a)', papel: 'auxiliar' },
  auxiliar: { r: 'Auxiliar veterinário(a)', papel: 'auxiliar' },
  banhista: { r: 'Banhista / Tosador(a)', papel: 'auxiliar', muda: { monitorar: false } },
  motorista: { r: 'Motorista do Taxi Dog', papel: 'auxiliar', muda: { monitorar: false } },
  estagiario: { r: 'Estagiário(a)', papel: 'auxiliar' },
  outro: { r: 'Outro', papel: 'auxiliar', muda: { monitorar: false } },
};
export const nomeCargo = (c?: string) => CARGOS[c ?? '']?.r ?? CARGOS.outro.r;
export const permissoesDoCargo = (c: string): Record<Permissao, boolean> => ({ ...permissoesPadrao(CARGOS[c].papel), ...CARGOS[c].muda });
