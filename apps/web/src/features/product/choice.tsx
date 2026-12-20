"use client";
import * as Select from "@radix-ui/react-select";
import { ChevronDown, Check } from "lucide-react";
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";

type Item = { label: string; value: string; disabled?: boolean; danger?: boolean };
type ChoiceProps = {
  label?: string;
  value?: string | number;
  defaultValue?: string;
  name?: string;
  disabled?: boolean;
  title?: string;
  options?: Item[];
  children?: ReactNode;
  onChange?: (value: string) => void;
};

// Keep option markup close to the form, including disabled and empty options.
function readOptions(children: ReactNode): Item[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string | number; children: ReactNode; disabled?: boolean; "data-danger"?: boolean }>(child)
        || child.type !== "option") return [];
    const { value, children: text, disabled } = child.props;
    const label = Children.toArray(text).join("");
    return [{ value: String(value ?? label), label, disabled, danger: child.props["data-danger"] }];
  });
}

export function Choice({ label, value, defaultValue, name, disabled, title, options, children, onChange }: ChoiceProps) {
  const items = options ?? readOptions(children);
  const [local, setLocal] = useState(defaultValue);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = items.find(item => item.value === String(value ?? local ?? ""))
    ?? items.find(item => !item.disabled);
  const current = selected?.value ?? "";
  useEffect(() => {
    const form = trigger.current?.form;
    if (!form || value !== undefined) return;
    const reset = () => setLocal(defaultValue);
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue, value]);

  // Radix reserves the empty string. Submit the original value, including "".
  return (
    <>
      <Select.Root
        disabled={disabled || !items.length}
        value={"v:" + current}
        onValueChange={(encoded) => {
          const next = encoded.slice(2);
          if (value === undefined) setLocal(next);
          onChange?.(next);
        }}
      >
        <Select.Trigger ref={trigger} aria-label={label} title={title ?? selected?.label} className="tf-choice">
          <Select.Value>{selected?.label ?? "No options"}</Select.Value>
          <Select.Icon><ChevronDown size={16} /></Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className="tf-choice-list" position="popper" align="start"
            sideOffset={6} collisionPadding={{ top: 10, bottom: 10, left: 0, right: 0 }}>
            <Select.Viewport>
              {items.map((item) => (
                <Select.Item className={item.danger ? "tf-option red" : "tf-option"} key={item.value} value={"v:" + item.value}
                  disabled={item.disabled} textValue={item.label}>
                  <Select.ItemText>{item.label}</Select.ItemText>
                  <Select.ItemIndicator><Check size={16} /></Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      {name && <input type="hidden" name={name} value={current} disabled={disabled || !selected} />}
    </>
  );
}
