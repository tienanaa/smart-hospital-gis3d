import Hospital from "@/app/hospitalRoom/hospital";
import HelpContact from "@/component/HelpContact";
export default function HospitalPage() {
  return (
    <main className="h-dvh w-full overflow-hidden bg-[#1a1a1a]">
      <Hospital />
      <HelpContact />
    </main>
  );
}
