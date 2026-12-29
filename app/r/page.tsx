import type { Metadata } from "next";
import Enter from "@/components/Enter";
export const metadata: Metadata = { title: "Someone is waiting at a door. DONO", robots: { index: false } };
export default function Page() { return <Enter />; }
