import { ARRAY_LIBRARY_DTS } from './array-library.js';

export const STANDARD_INTERFACES_DTS = `${ARRAY_LIBRARY_DTS}
interface Boolean {}
interface Function {}
interface CallableFunction extends Function {}
interface NewableFunction extends Function {}
interface IArguments {}
interface Number {}
interface Object {}
interface RegExp {}
interface String {}
`;
