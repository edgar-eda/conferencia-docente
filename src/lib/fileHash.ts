export async function computeFileHash(file:File):Promise<string>{
  const buf=await file.arrayBuffer();
  const hashBuf=await crypto.subtle.digest('SHA-256',buf);
  return Array.from(new Uint8Array(hashBuf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
