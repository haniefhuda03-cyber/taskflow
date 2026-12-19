"use client";
import { usePathname } from "next/navigation";
import { Skeleton } from "@/features/product/common";
export default function Loading() {
  return <Skeleton kind={usePathname()} />;
}
