export function createMongoConversationRepository(Model){
  const plain=row=>row?{id:row.actionId,kind:row.kind,state:row.state,draft:row.draft,result:row.result,expiresAt:new Date(row.expiresAt).getTime(),revision:row.revision||1}:null;
  return {
    async read(userId){const row=await Model.findOne({_id:userId,expiresAt:{$gt:new Date()}}).lean();return plain(row)},
    async write(userId,session){await Model.updateOne({_id:userId},{$set:{actionId:session.id,kind:session.kind,state:session.state,draft:session.draft,result:session.result,expiresAt:new Date(session.expiresAt)},$inc:{revision:1}},{upsert:true,setDefaultsOnInsert:true});},
    async remove(userId){await Model.deleteOne({_id:userId})},
    async update(userId,now,fn){
      for(let attempt=0;attempt<8;attempt++){
        const row=await Model.findOne({_id:userId}).lean();
        let session=plain(row);
        if(session&&session.expiresAt<=now){await Model.deleteOne({_id:userId,revision:row.revision});session=null}
        const out=fn(session);
        if(!row){if(!out.session)return out.result;return out.result}
        if(!out.session){const deleted=await Model.deleteOne({_id:userId,revision:row.revision});if(deleted.deletedCount)return out.result;continue}
        const saved=await Model.updateOne({_id:userId,revision:row.revision},{$set:{actionId:out.session.id,kind:out.session.kind,state:out.session.state,draft:out.session.draft,result:out.session.result,expiresAt:new Date(out.session.expiresAt)},$inc:{revision:1}});
        if(saved.modifiedCount)return out.result;
      }
      throw new Error('Conversation changed concurrently. Please retry.');
    }
  };
}
