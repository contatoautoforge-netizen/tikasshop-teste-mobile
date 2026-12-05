import {makeCodefy} from './codefy.mjs';
const {CODEFY_PUBLIC_KEY:publicKey,CODEFY_SECRET_KEY:secretKey}=process.env;
if(!publicKey || !secretKey)throw Error('Credenciais Codefy ausentes.');
await makeCodefy({publicKey,secretKey}).verifyAccount();
console.log('Codefy: conta ativa de produção confirmada por consulta autenticada.');
