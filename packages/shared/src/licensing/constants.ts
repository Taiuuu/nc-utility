export const LICENSE_KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const LICENSE_KEY_LENGTH = 16;
export const LICENSE_KEY_PREFIX = 'NC';

export const LICENSE_TOKEN_ISSUER = 'nc-utility';
export const LICENSE_TOKEN_AUDIENCE = 'nc-utility-desktop';
export const LICENSE_TOKEN_TTL_SECONDS = 604800;
export const LICENSE_TOKEN_RENEW_AFTER_SECONDS = 86400;
export const LICENSE_TOKEN_VERSION = 1;

export const LICENSE_KEY_ID_REGEX = /^[a-z0-9._-]{1,64}$/;

export const FINGERPRINT_HASH_REGEX = /^[0-9a-f]{64}$/;
export const DEVICE_NAME_MAX_LENGTH = 120;
export const OS_VERSION_MAX_LENGTH = 120;
export const APP_VERSION_MAX_LENGTH = 40;
