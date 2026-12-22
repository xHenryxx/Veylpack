'use strict';
const path=require('node:path');
const {version}=require('../package.json');
module.exports=process.env.VEYLPACK_CANDIDATE==='1'?path.resolve('release',version):path.resolve('distribution');
