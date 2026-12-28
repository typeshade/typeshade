import { install as installArrays } from './arrays.js';
import { install as installFuse } from './fuse.js';
import { install as installIndirect } from './indirect.js';
import { install as installMipmaps } from './mipmaps.js';
import { install as installTextureWrite } from './texture-write.js';

installArrays();
installFuse();
installIndirect();
installMipmaps();
installTextureWrite();
