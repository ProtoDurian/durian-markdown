import { definePart } from "../types";
import { LOG_KEYS, parseLog, logLlm, logRaws, type LogSpec } from "./logview";
import { TIME_MODES, normZone, validZone } from "./time";
import { logCaps, type QueryCaps } from "./query";
export interface LogData extends LogSpec { title: string; time: string; zone: string; text: string; caps: QueryCaps; wrap: boolean }
export default definePart<LogData>({ name: "log", form: "fenced", steps: false, llmKind: "own",
 parse(input, ctx) {
   const caps = logCaps(ctx.limits), a = input.attrs;
   const d = parseLog(input.body, input.bodyLine, a, ctx.budget, ctx.limits.logLines, caps);
   if (!input.body.trim()) d.errors.push({ line: input.line, msg: "log is empty: paste the log lines" });
   if(a.wrap!==undefined&&!['on','off'].includes(a.wrap))d.errors.push({line:input.line,msg:'wrap=: use on or off (default on)'});
   if(a.time!==undefined&&!(TIME_MODES as readonly string[]).includes(a.time))d.errors.push({line:input.line,msg:`time=: use ${TIME_MODES.join(", ")} (default as-written)`});
   if(a.zone!==undefined&&!validZone(a.zone))d.errors.push({line:input.line,msg:'zone=: use local (the reader\'s zone), utc, or a zone name such as Europe/Paris (default local)'});
   for (const k of Object.keys(a)) { ctx.budget.charge(k.length+1); if (!LOG_KEYS.includes(k)) d.errors.push({ line: input.line, msg: `unknown option "${k}" (options: ${LOG_KEYS.join(", ")})` }); }
   return { ...d, title: a.title ?? "", time: a.time ?? "as-written", zone: normZone(a.zone ?? "local"), wrap:a.wrap!=='off', text: logLlm(d,a,logRaws(input.body),ctx.budget), caps };
 }, llm: d=>d.text, check: d=>d.errors.map(e=>({line:e.line,message:e.msg})) });
