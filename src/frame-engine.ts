// Injected only into frames that really need converting.
import {apply,remove} from './engine';
(globalThis as {__darkFrameEngine?:object}).__darkFrameEngine??={apply,remove};
