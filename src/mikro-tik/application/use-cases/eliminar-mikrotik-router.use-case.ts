import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { MikrotikRouterRepositoryPort } from '../../domain/ports/mikrotik-router-repository.port';

import { MIKROTIK_ROUTER_REPOSITORY } from '../../infra/tokens/mikrotik-router.tokens';

export type EliminarMikrotikRouterResult = {
  id: number;
  eliminado: true;
};

@Injectable()
export class EliminarMikrotikRouterUseCase {
  private static readonly MAX_NAME_LENGTH = 160;

  constructor(
    @Inject(MIKROTIK_ROUTER_REPOSITORY)
    private readonly repository: MikrotikRouterRepositoryPort,
  ) {}

  async execute(id: number): Promise<EliminarMikrotikRouterResult> {
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('id debe ser un entero positivo.');
    }

    const router = await this.repository.findById(id);

    if (!router) {
      throw new NotFoundException(`No existe el router MikroTik ${id}.`);
    }

    /*
     * DELETE idempotente.
     *
     * Si ya fue retirado, no volvemos
     * a modificar el nombre.
     */
    if (!router.activo) {
      return {
        id,
        eliminado: true,
      };
    }

    const nombreArchivado = await this.buildArchivedName({
      empresaId: router.empresaId,
      nombreActual: router.nombre,
    });

    router.retirar(nombreArchivado);

    await this.repository.update(router);

    return {
      id,
      eliminado: true,
    };
  }

  private async buildArchivedName(params: {
    empresaId: number;
    nombreActual: string;
  }): Promise<string> {
    let correlativo = 1;

    while (correlativo <= 9999) {
      const correlativoTexto = String(correlativo).padStart(2, '0');

      const suffix = ` [DESACTIVADO-${correlativoTexto}]`;

      const maxBaseLength =
        EliminarMikrotikRouterUseCase.MAX_NAME_LENGTH - suffix.length;

      const baseName = params.nombreActual
        .trim()
        .slice(0, maxBaseLength)
        .trimEnd();

      const candidate = `${baseName}${suffix}`;

      const existing = await this.repository.findByName({
        empresaId: params.empresaId,
        nombre: candidate,
      });

      if (!existing) {
        return candidate;
      }

      correlativo += 1;
    }

    throw new Error(
      'No fue posible generar un nombre histórico para el router MikroTik.',
    );
  }
}
