export const ERROR_WORD = '_err_word';
export const ERROR_OUT = '_err_out';

export const ERROR_NAMES = {
  binding: '_err',
  struct: '_Err',
  stop: '_err_stop',
  word: ERROR_WORD,
  out: ERROR_OUT,
} as const;

export const ERROR_CODE_SHIFT = 16777216;

export const ERROR_SITE_LIMIT = ERROR_CODE_SHIFT;
