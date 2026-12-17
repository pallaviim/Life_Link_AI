export class GroqError extends Error {
  constructor(kind){super(`Groq request ${kind}`);this.name='GroqError';this.kind=kind}
}

export async function groqCompletion({apiKey,model,messages,temperature=0,maxTokens=300,responseFormat,timeoutMs=8000,fetchImpl=globalThis.fetch}){
  if(!apiKey)return null;
  let response;
  try{
    response=await fetchImpl('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages,temperature,max_completion_tokens:maxTokens,...(responseFormat?{response_format:responseFormat}:{})}),signal:AbortSignal.timeout(timeoutMs)});
  }catch(error){throw new GroqError(['TimeoutError','AbortError'].includes(error?.name)?'timeout':'connection failed')}
  if(!response.ok)throw new GroqError(response.status===429?'rate limited':`HTTP ${response.status}`);
  let data;try{data=await response.json()}catch{throw new GroqError('returned invalid JSON')}
  const content=data?.choices?.[0]?.message?.content;
  if(typeof content!=='string'||!content.trim())throw new GroqError('returned an empty response');
  return content;
}

export async function groqStructuredIntent(options,validate){
  const content=await groqCompletion({...options,responseFormat:{type:'json_object'}});
  if(content===null)return null;
  let value;try{value=JSON.parse(content)}catch{throw new GroqError('returned invalid structured output')}
  const accepted=validate(value);
  if(!accepted)throw new GroqError('returned unsupported structured output');
  return accepted;
}
