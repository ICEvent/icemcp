const el = id => document.getElementById(id);
const say = text => { el("message").textContent = text; };
const redirect = location.origin + "/connect";
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const hex = bytes => Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
let token, config;
async function json(url, options={}) {
  const response = await fetch(url,{...options,redirect:"error",cache:"no-store"});
  if (!response.ok) throw Error();
  return response.json();
}
const manage = (action,fields={}) => json("/api/binding",{method:"POST",
  headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
  body:JSON.stringify({action,...fields})});
function display(data) {
  say(data.until ? "已连接日历 " + data.calendar + "，到期时间 " + new Date(data.until).toLocaleString() : "当前没有已连接的日历。");
}
async function start() {
  if (window.top !== window.self) throw Error();
  const params = new URLSearchParams(location.search);
  history.replaceState(null,"",redirect);
  config = await json("/api/binding");
  el("login").onclick = async () => {
    const verifier = random(), state = random();
    sessionStorage.setItem("icevent.login",JSON.stringify({verifier,state}));
    const challenge = b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)));
    const url = new URL(config.authorize);
    for (const [k,v] of Object.entries({client_id:config.client,redirect_uri:redirect,response_type:"code",
      scope:"icevent.bind",resource:config.resource,state,code_challenge:challenge,code_challenge_method:"S256"}))
      url.searchParams.set(k,v);
    location.assign(url);
  };
  if (!params.has("code")) {
    el("login").hidden = false;
    return say("请使用与 MCP 客户端相同的账户登录。");
  }
  const pending = JSON.parse(sessionStorage.getItem("icevent.login"));
  sessionStorage.removeItem("icevent.login");
  if (!pending || params.get("state") !== pending.state) throw Error();
  const response = await json(config.token,{method:"POST",body:new URLSearchParams({
    grant_type:"authorization_code",client_id:config.client,code:params.get("code"),
    redirect_uri:redirect,code_verifier:pending.verifier,resource:config.resource})});
  if (!response.access_token) throw Error();
  token = response.access_token;
  const status = await manage("status");
  el("account").textContent = "授权账户 ID · " + status.sub;
  el("settings").hidden = false;
  display(status);
}
const ii = "https://id.ai";
function authorize(popup,key) {
  return new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>finish(),170000);
    function finish(result) {
      clearTimeout(timer);
      window.removeEventListener("message",receive);
      popup.close();
      if (result) resolve(result); else reject(Error());
    }
    function receive({origin,source,data}) {
      if (origin !== ii || source !== popup) return;
      if (data?.kind === "authorize-ready") popup.postMessage({
        kind:"authorize-client",sessionPublicKey:new Uint8Array(key),maxTimeToLive:900000000000n,
        ...(config.derivationOrigin ? {derivationOrigin:config.derivationOrigin} : {})
      },ii);
      if (data?.kind === "authorize-client-success") finish(data);
      if (data?.kind === "authorize-client-failure") finish();
    }
    window.addEventListener("message",receive);
    popup.location.href = ii + "/#authorize";
  });
}
el("grant").onclick = async () => {
  const input = el("calendar");
  if (!input.reportValidity()) return;
  const popup = window.open("about:blank","_blank","popup,width=540,height=720");
  if (!popup) return say("请允许弹出窗口后重试。");
  input.disabled = el("grant").disabled = true;
  try {
    say("正在等待 Internet Identity 确认…");
    const {publicKey} = await manage("begin",{calendar:input.value});
    const result = await authorize(popup,publicKey);
    const chain = JSON.stringify({publicKey:hex(result.userPublicKey),
      delegations:result.delegations.map(({delegation,signature})=>{
        if (delegation.targets !== undefined) throw Error();
        return {signature:hex(signature),delegation:{pubkey:hex(delegation.pubkey),
          expiration:delegation.expiration.toString(16)}};
      })});
    display(await manage("finish",{chain}));
  } catch {
    popup.close();
    say("未能确认授权。请刷新后检查账户、日历成员资格和授权状态。");
  } finally { input.disabled = el("grant").disabled = false; }
};
el("revoke").onclick = async () => {
  try { display(await manage("revoke")); }
  catch { say("未能确认撤销，请重新登录后重试。"); }
};
start().catch(()=>say("授权服务未配置或登录失败，请刷新重试。"));
