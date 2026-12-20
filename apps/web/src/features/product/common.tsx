"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, CircleCheck, CircleAlert, Trash2, X } from "lucide-react";
import { explainError } from "@/lib/ui-text";
export { Failed } from "@/components/status-card";
import type { Membership, Profile } from "@/lib/api/auth-adapter";
import { apiGet, apiSend } from "@/lib/api/client";

type Tone = "success" | "error" | "info" | "warning";
type Message = { id: string; text: string; tone: Tone };
type Question = {
  title: string;
  detail: string;
  action: string;
  match?: string;
  answer: (yes: boolean) => void;
};
type Context = {
  profile: Profile;
  selected?: Membership;
  notify: (text: string, tone?: Tone) => void;
  confirm: (
    title: string,
    detail: string,
    action?: string,
    match?: string,
  ) => Promise<boolean>;
};
const Product = createContext<Context | null>(null);
export function useFeedback() {
  return useContext(Product);
}
export function useProduct() {
  const value = useContext(Product);
  if (!value) throw Error("Sign in first.");
  return value;
}
export function useData<T>(path: string, interval?: number, active = true) {
  return useQuery({
    queryKey: ["product", path],
    queryFn: async () => (await apiGet<T>(path)).data,
    refetchInterval: interval,
    enabled: active,
    retry: false,
  });
}
export function useAction() {
  const { notify } = useProduct();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const run = async <T,>(
    path: string,
    method: "POST" | "PATCH" | "DELETE",
    body: unknown,
    message: string,
    success?: (value: T) => void,
  ) => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      const res = await apiSend<T>(path, method, body);
      notify(message);
      success?.(res?.data);
      await client.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0] !== "auth" ||
          /^\/(me$|me\/photo|workspaces)/.test(path),
      });
      return true;
    } catch (e) {
      notify(problem(e), "error");
      return false;
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  return { pending, run };
}
export const problem = explainError;
export const friendly = (s: string) =>
  s === "TODO"
    ? "To do"
    : s.slice(0, 1).toUpperCase() +
      s.slice(1).toLowerCase().replaceAll("_", " ");
export const form = (el: HTMLFormElement) =>
  Object.fromEntries(new FormData(el)) as Record<string, string>;
export const dateKey = (date: Date, zone: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(date);
export const localStamp = (iso: string, zone: string) =>
  dateKey(new Date(iso), zone) +
  "T" +
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
export function instant(local: string, zone: string) {
  const target = Date.parse(local + ":00Z");
  let ms = target;
  for (let i = 0; i < 3; i++)
    ms +=
      target -
      Date.parse(localStamp(new Date(ms).toISOString(), zone) + ":00Z");
  if (localStamp(new Date(ms).toISOString(), zone) !== local)
    throw Error("That local time does not exist. Choose another time.");
  return new Date(ms).toISOString();
}
export const pretty = (iso: string, zone: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: zone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
function Toast({
  item,
  close,
}: {
  item: Message;
  close: (id: string) => void;
}) {
  const [pause, setPause] = useState(false);
  useEffect(() => {
    if (pause) return;
    const id = setTimeout(
      () => close(item.id),
      { success: 4000, error: 8000, warning: 6000, info: 5000 }[item.tone],
    );
    return () => clearTimeout(id);
  }, [pause, close, item]);
  return (
    <div
      className={"tf-toast " + item.tone}
      role={item.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPause(true)}
      onMouseLeave={() => setPause(false)}
      onFocus={() => setPause(true)}
      onBlur={() => setPause(false)}
    >
      {item.tone === "error" ? <CircleAlert /> : <CircleCheck />}
      <span>{item.text}</span>
      <button aria-label="Dismiss" onClick={() => close(item.id)}>
        <X />
      </button>
    </div>
  );
}
export function Modal({
  title,
  description,
  close,
  children,
}: {
  title: string;
  description?: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="tf-shade" />
        <Dialog.Content
          className="tf-dialog tf"
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div className="tf-row">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          <Dialog.Description className={description ? "" : "visually-hidden"}>
            {description ?? title}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function ProductProvider({
  profile,
  selected,
  children,
}: {
  profile: Profile;
  selected?: Membership;
  children: ReactNode;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState<Question>();
  const [match, setMatch] = useState("");
  const close = useCallback(
    (id: string) => setMessages((prev) => prev.filter((m) => m.id !== id)),
    [],
  );
  const notify = useCallback(
    (text: string, tone: Tone = "success") =>
      setMessages((prev) => [
        ...prev.slice(-2),
        { id: crypto.randomUUID(), tone, text },
      ]),
    [],
  );
  const confirm = useCallback(
    (title: string, detail: string, action = "Delete", match?: string) =>
      new Promise<boolean>((answer) => {
        setMatch("");
        setQuestion({ title, detail, action, match, answer });
      }),
    [],
  );
  useEffect(() => {
    const message = sessionStorage.getItem("tf.notice");
    if (message) {
      sessionStorage.removeItem("tf.notice");
      notify(message);
    }
    function receive(event: Event) {
      const { ok, message } = (
        event as CustomEvent<{ ok: boolean; message: string }>
      ).detail;
      notify(ok ? message.replaceAll("_", " ") : explainError(message), ok ? "success" : "error");
    }
    window.addEventListener("taskflow:feedback", receive);
    return () => window.removeEventListener("taskflow:feedback", receive);
  }, [notify]);
  const finish = (ok: boolean) => {
    question?.answer(ok);
    setQuestion(undefined);
  };
  return (
    <Product.Provider value={{ profile, selected, notify, confirm }}>
      {children}
      {question && (
        <Modal
          title={question.title}
          description={question.detail}
          close={() => finish(false)}
        >
          {question.match && (
            <label>
              Type “{question.match}” to confirm
              <input
                autoComplete="off"
                value={match}
                onChange={(e) => setMatch(e.target.value)}
              />
            </label>
          )}
          <div className="tf-actions">
            <button onClick={() => finish(false)}>Cancel</button>
            <button
              className="destructive"
              disabled={!!question.match && match !== question.match}
              onClick={() => finish(true)}
            >
              {question.action}
            </button>
          </div>
        </Modal>
      )}
      <div className="tf-toasts">
        {messages.map((item) => (
          <Toast key={item.id} item={item} close={close} />
        ))}
      </div>
    </Product.Provider>
  );
}
export function Disclosure({ title, deletionWarning, children }: {
  title: string;
  deletionWarning?: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className={deletionWarning ? "tf-disclosure tf-panel tf-deletion" : "tf-disclosure"}>
      <button
        type="button"
        className="tf-disclosure-trigger"
        aria-expanded={open}
        aria-controls={id}
        aria-labelledby={id + "-title"}
        aria-describedby={deletionWarning ? id + "-warning" : undefined}
        onClick={() => setOpen(!open)}
      >
        {deletionWarning && (
          <span className="tf-deletion-icon" aria-hidden="true"><Trash2 size={19} /></span>
        )}
        <span className="tf-disclosure-label">
          <span id={id + "-title"}>{title}</span>
          {deletionWarning && <small id={id + "-warning"}>{deletionWarning}</small>}
        </span>
        <span className="tf-disclosure-chevron" aria-hidden="true"><ChevronDown size={18} /></span>
      </button>
      <div id={id} hidden={!open} className="tf-disclosure-content">{children}</div>
    </div>
  );
}

export function Heading({
  kicker,
  title,
  sub,
  children,
}: {
  kicker: string;
  title: string;
  sub: string;
  children?: ReactNode;
}) {
  return (
    <div className="tf-head">
      <div>
        <span className="tf-kicker">{kicker}</span>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {children}
    </div>
  );
}
export function Skeleton({kind="list"}:{kind?:string}){
 const line=(width:string,height=16)=><div className="ghost" style={{width,height}}/>;
 const input=(height=42)=><div className="tf-placeholder">{line("35%",13)}{line("100%",height)}</div>;
 const rows=(count:number)=>Array.from({length:count},(_,i)=><div key={i} className="tf-row line">{line("53%",18)}{line("20%",24)}</div>);
 const board=kind==="/board",journal=kind==="/journal"||kind==="/team-logbook";
 const content=()=>{
  if(board)return <>{line("100%",112)}<div className="tf-placeholder-board">
   {[0,1,2,3,4].map(i=><div className="tf-panel" key={i}>{line("64%",20)}{line("100%",125)}{line("100%",125)}</div>)}</div></>;
  if(kind==="/")return <><div className="tf-metrics">{[1,2,3,4].map(i=><div className="tf-panel" key={i}>{line("62%")}{line("30%",32)}</div>)}</div>
  <div className="tf-split"><div className="tf-panel">{line("50%",21)}{rows(3)}{line("100%",9)}</div><div className="tf-stack">{line("100%",158)}{line("100%",126)}</div></div></>;
  if(kind==="detail")return <div className="tf-panel">{input(100)}<div className="tf-fields">{input()}{input()}</div>{rows(3)}</div>;
  if(journal||["/members","/profile","/support","/inbox"].includes(kind))return <>
   {kind==="/members"&&<div className="tf-panel">{line("34%",20)}{line("100%",44)}{rows(1)}</div>}
   <div className="tf-split"><div className="tf-panel">{line("55%",22)}{input()}{journal?<>{input(110)}{input(72)}{input(72)}{input(72)}</>:rows(4)}</div><div className="tf-panel">{line("58%",22)}{line("100%",42)}{rows(journal?1:4)}</div></div></>;
  return <div className="tf-panel"><div className="tf-row">{line("60%",42)}{line("22%",42)}</div>{kind==="/personal"&&<div className="tf-row">{line("46%",42)}{line("20%",42)}{line("20%",42)}</div>}{line("100%",40)}{rows(5)}</div>;
 };
 return <div className="tf tf-loading" aria-busy="true" role="status" aria-label="Loading">
 <div className="tf-head"><div className="tf-placeholder">{line("30%",12)}{line("65%",34)}{line("95%")}</div>{kind!=="detail"&&line("126px",42)}</div>
 {content()}</div>;
}
export function go(
  id: string,
  path = "/board",
  message = "Workspace selected.",
) {
  if (id) sessionStorage.setItem("tf.workspace", id);
  else sessionStorage.removeItem("tf.workspace");
  sessionStorage.setItem("tf.notice", message);
  location.assign(path);
}
