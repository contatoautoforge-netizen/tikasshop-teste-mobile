// A single permanent slot for this pilot, shared by every instance and deployment.
export const pilotPath='pilotos/pixnerva/drift-1';
export const pilotDuration=24*60*60*1000;

export function pilotSelector({readVersion,writeVersion,now=Date.now}){
  return async (numero,quote)=>{
    const [item]=quote.items;
    if(quote.total!==10790 || quote.items.length!==1 || item.quantity!==1 ||
      item.unitCents!==10790 || !/^drift-\d+$/.test(item.productId??''))return false;
    const record=await readVersion(pilotPath);
    if(!record)return false;
    if(record.value.owner)return record.value.owner===numero && record.value.status==='reserved';
    const time=now();
    if(record.value.status!=='open' || !Number.isFinite(record.value.openedAt) ||
      time<record.value.openedAt || time>=record.value.openedAt+pilotDuration)return false;
    if(!record.etag)throw Error('Reserva sem versão');
    try{
      await writeVersion(pilotPath,{...record.value,status:'reserved',owner:numero,reservedAt:time},record.etag);
      return true;
    }catch(error){
      // A competing order or a timeout after the write. Resolve ownership before issuing.
      const latest=await readVersion(pilotPath);
      if(latest?.value.owner)return latest.value.owner===numero && latest.value.status==='reserved';
      if(latest?.value.status==='closed')return false;
      throw error;
    }
  };
}
