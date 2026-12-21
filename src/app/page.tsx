import { Studio } from "@/components/Studio";

export default function Home() {
  return <Studio demo={process.env.DEMO_MODE === "1"} />;
}
