// Test-only HTTP double. It has no outbound transport and keeps no files.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
const messages = [];
let fail = false;
const ids = new Map();
createServer(async (req,res) => {
  res.setHeader("content-type","application/json");
  res.setHeader("cache-control","no-store");
  const send = (status,value) => { res.statusCode = status; res.end(JSON.stringify(value)); };
  if (req.method === "GET" && req.url === "/mail") return send(200,messages);
  if (req.method === "POST" && req.url === "/unavailable") {fail=true; return send(200,{});}
  if (req.method === "POST" && req.url === "/available") {fail=false; return send(200,{});}
  if (req.method !== "POST" || req.url !== "/emails" || req.headers.authorization !== "Bearer re_localTestOnlyNeverUse")
    return send(403,{message:"Test transport only."});

  let body = "";
  for await (const c of req) body += c;
  try {
    const message = JSON.parse(body);
    if (fail && message.subject.startsWith("TaskFlow bug report ")) return send(503,{name:"application_error",message:"Test interruption."});
    const key = req.headers["idempotency-key"];
    if(key && ids.has(key)) return send(200,{id:ids.get(key)});
    const id=randomUUID();
    if(key) ids.set(key,id);
    messages.push({id,key,to:message.to,from:message.from,replyTo:message.reply_to,subject:message.subject,text:message.text,attachments:message.attachments?.length??0});
    if(messages.length>50) messages.shift();
    send(200,{id});
  } catch {send(400,{message:"Bad test payload"});}
}).listen(3121,"0.0.0.0");
