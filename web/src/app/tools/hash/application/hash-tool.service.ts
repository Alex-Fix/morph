import { Injectable, inject } from '@angular/core';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { StatsService } from '../../../core/stats/stats.service';
import { HASH_ALGORITHMS, HashAlgorithm, toHex } from '../domain/hash-format';

/** Hashing uses WebCrypto, which already runs off the main thread, so no worker is needed here. */
@Injectable()
export class HashToolService {
  private readonly stats = inject(StatsService);

  async hashAll(data: BufferSource): Promise<Record<HashAlgorithm, string>> {
    if (!globalThis.crypto?.subtle) {
      throw new ToolError('Hashing needs a secure connection. Open Morph over https (or on localhost) and try again.');
    }
    const entries = await Promise.all(
      HASH_ALGORITHMS.map(async (alg) => [alg, toHex(new Uint8Array(await crypto.subtle.digest(alg, data)))] as const),
    );
    return Object.fromEntries(entries) as Record<HashAlgorithm, string>;
  }

  /** Only the action and the byte size are reported, never the text, file name or result. */
  record(converter: string, inputExt: string, sizeBytes: number, error?: unknown): void {
    void this.stats.record({ tool: 'hash', converter, inputExt, sizeBytes, ...(error === undefined ? {} : { error }) });
  }
}
