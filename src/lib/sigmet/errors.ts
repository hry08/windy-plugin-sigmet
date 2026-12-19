export type SigmetErrorCode =
    | 'network'
    | 'http'
    | 'rate-limit'
    | 'timeout'
    | 'format'
    | 'incomplete';

export class SigmetError extends Error {
    readonly code: SigmetErrorCode;
    readonly status: number | undefined;
    readonly retryAfterMs: number | undefined;

    constructor(
        code: SigmetErrorCode,
        message: string,
        details: { status?: number; retryAfterMs?: number } = {},
    ) {
        super(message);
        this.name = 'SigmetError';
        this.code = code;
        this.status = details.status;
        this.retryAfterMs = details.retryAfterMs;
    }
}
