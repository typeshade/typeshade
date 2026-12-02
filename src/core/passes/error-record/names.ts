export const ERROR_NAMES = {
  binding: '_err',
  struct: '_Err',
  stop: '_err_stop',
} as const;

export const ERROR_CODE_SHIFT = 16777216;

export const ERROR_SITE_LIMIT = ERROR_CODE_SHIFT;
