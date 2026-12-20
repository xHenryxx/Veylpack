import {resolvePackModel,ratesForModel} from './packCollation.mjs';
export function packRarityRates(groups,profile,fixed=false,setName=''){return ratesForModel(groups,resolvePackModel(groups,profile,setName),fixed);}
