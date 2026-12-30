import { useState } from "react";
import { Platform, Pressable, Text, View, useColorScheme } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File } from "expo-file-system";
import { getExportRows } from "@/data/daily-reports";
import {
  displayDay,
  periodFor,
  reportHtml,
  type Interval,
} from "@/utils/report-pdf";

async function sharePdf(html: string) {
  if (Platform.OS === "web") {
    const frame = document.createElement("iframe");
    frame.style.cssText =
      "position:fixed;left:-10000px;top:0;width:800px;height:1100px";
    frame.onload = () => {
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 60000);
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
  });
  try {
    await Sharing.shareAsync(uri, {
      dialogTitle: "Ruaj ose ndaj raportin",
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
    });
  } finally {
    const temp = new File(uri);
    if (temp.exists) temp.delete();
  }
}
export function ReportExport({
  name,
  projectId,
  demo,
}: {
  name: string;
  projectId: string;
  demo: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [interval, setIntervalType] = useState<Interval>("week");
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const dark = useColorScheme() === "dark";
  const color = dark ? "#c6def5" : "#24496b";
  const period = periodFor(interval, offset);
  async function generate() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const rows = await getExportRows(projectId, period.start, period.end);
      if (!rows.length) {
        setMessage("Nuk ka raporte të dukshme në këtë periudhë.");
        return;
      }
      await sharePdf(reportHtml(name, demo, interval, period, rows));
    } catch {
      setMessage("Eksporti dështoi. Kontrollo lidhjen dhe provo përsëri.");
    } finally {
      setBusy(false);
    }
  }
  function button(
    label: string,
    press: () => void,
    selected = false,
    disabled = false,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={busy || disabled}
        onPress={() => {
          setMessage("");
          press();
        }}
        style={{
          padding: 11,
          borderRadius: 10,
          backgroundColor: selected ? "#28597e" : dark ? "#203b50" : "#e5eff7",
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <Text
          style={{
            fontWeight: "600",
            color: selected ? "white" : color,
            textAlign: "center",
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 10, marginVertical: 14 }}>
      {button(open ? "Mbyll eksportin" : "Eksporto raportin PDF", () =>
        setOpen(!open),
      )}
      {open && (
        <>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {button(
              "Javor",
              () => {
                setIntervalType("week");
                setOffset(0);
              },
              interval === "week",
            )}
            {button(
              "Mujor",
              () => {
                setIntervalType("month");
                setOffset(0);
              },
              interval === "month",
            )}
          </View>
          <Text style={{ fontSize: 16, color, fontWeight: "700" }}>
            {displayDay(period.start)} – {displayDay(period.end)}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {button("‹ Më herët", () => setOffset(offset - 1))}
            {button(
              "Më vonë ›",
              () => setOffset(offset + 1),
              false,
              offset === 0,
            )}
          </View>
          <Text style={{ color }}>
            Përfshin autorët, punën, progresin dhe problemet. Pa fotografi ose
            koordinata. Ndaje vetëm me personat e autorizuar.
          </Text>
          {button(
            busy
              ? "Po përgatitet…"
              : Platform.OS === "web"
                ? "Printo / Ruaj PDF"
                : "Krijo dhe ndaj PDF",
            () => void generate(),
            true,
          )}
          {!!message && (
            <Text accessibilityRole="alert" style={{ color }}>
              {message}
            </Text>
          )}
        </>
      )}
    </View>
  );
}
