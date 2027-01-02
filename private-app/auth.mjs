// Shared high-entropy login; no third-party identity or billing setup.
const encoder=new TextEncoder();
const COOKIE="__Host-flightwatch_session";
const MAX_AGE=14*24*60*60;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const unhex=s=>Uint8Array.from(s.match(/../g),b=>parseInt(b,16));
const key=secret=>crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const message=encoder.encode("flightwatch-password-verification-v1");
const now=()=>Math.floor(Date.now()/1000);
export const configured=env=>typeof env.FLIGHTWATCH_PASSWORD==="string"&&env.FLIGHTWATCH_PASSWORD.length>=24;
export async function verifyPassword(env, candidate){
  if(!configured(env)||typeof candidate!=="string"||candidate.length<24||candidate.length>512)return false;
  const proof=await crypto.subtle.sign("HMAC",await key(candidate),message);
  return crypto.subtle.verify("HMAC",await key(env.FLIGHTWATCH_PASSWORD),proof,message);
}
export async function sessionCookie(env,origin){
  const expires=now()+MAX_AGE, nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const payload=expires+"."+nonce;
  const signature=hex(await crypto.subtle.sign("HMAC",await key(env.FLIGHTWATCH_PASSWORD),encoder.encode("flightwatch-session-v1:"+origin+":"+payload)));
  return COOKIE+"="+payload+"."+signature+"; Path=/; Max-Age="+MAX_AGE+"; Secure; HttpOnly; SameSite=Strict";
}
export async function authenticated(request,env){
  if(!configured(env))return false;
  const cookie=(request.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(COOKIE+"="));
  const value=cookie?.slice(COOKIE.length+1)||"";
  const match=value.match(/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/);
  if(!match||Number(match[1])<=now()||Number(match[1])>now()+MAX_AGE)return false;
  return crypto.subtle.verify("HMAC",await key(env.FLIGHTWATCH_PASSWORD),unhex(match[3]),encoder.encode("flightwatch-session-v1:"+new URL(request.url).origin+":"+match[1]+"."+match[2]));
}
export const expiredCookie=COOKIE+"=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict";
export const loginPage=(failed=false)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>FlightWatch · Private login</title><style>:root{color-scheme:light dark}*{box-sizing:border-box}body{font:16px system-ui;margin:0;padding:24px;min-height:100vh;display:grid;place-items:center}main{width:100%;max-width:380px;border:1px solid #8886;border-radius:20px;padding:24px}h1{margin:0}p{line-height:1.5;color:inherit}label{display:block;font-weight:600}input,button{font:inherit;width:100%;padding:12px;border-radius:10px;margin-top:8px}input{border:1px solid #8888}button{background:#147b69;color:white;border:0;cursor:pointer}small{opacity:.75}</style><main><h1>FlightWatch</h1><p>One daily check. Less searching.</p><form method="post" action="/login"><label>Shared password<input type="password" name="password" required autocomplete="current-password" maxlength="512"></label><button>Sign in</button></form>${failed?"<p role=alert>Incorrect password. Try again.</p>":""}<p><small>This is your private watchlist.</small></p></main></html>`;
