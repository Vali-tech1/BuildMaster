import { createDailyReport, getDailyReports } from "@/data/daily-reports";
import type { ReportPin, DailyReportWithPhotos } from "@/data/daily-reports";
import { PrivatePhoto } from "@/components/PrivatePhoto";
import { FormScrollView } from "@/components/FormScrollView";
import { formatProjectDate, mergeHistory } from "@/utils/construction-project";
import { pickSitePhotos, type SitePhoto } from "@/utils/site-photos";
import * as Location from "expo-location";
import { randomUUID } from "expo-crypto";
import { useSesioni } from "@/auth/sesioni";
import {
  readDraft,
  saveDraft,
  deleteDraft,
  supportsDrafts,
} from "@/data/offline";
import { ReportExport } from "@/components/ReportExport";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";

const MAX_PHOTOS = 5;
const PAGE_SIZE = 20;
function getTodayDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidReportDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function getErrorMessage(cause: unknown) {
  return cause instanceof Error
    ? cause.message
    : "Ndodhi një gabim i papritur. Provo përsëri.";
}

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function DailyReportsPanel({
  projectId,
  projectName,
  requireLocation,
  offlineOnly = false,
  archived = false,
  demo = false,
}: {
  offlineOnly?: boolean;
  archived?: boolean;
  demo?: boolean;
  requireLocation: boolean;
  projectId: string;
  projectName: string;
}) {
  const isDark = useColorScheme() === "dark";
  const { session } = useSesioni();
  const user = session?.user.id;
  const [draftId, setDraftId] = useState<string>();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [notice, setNotice] = useState("");
  const [opening, setOpening] = useState(false);
  const styles = useMemo(() => createStyles(isDark), [isDark]);
  const [reports, setReports] = useState<DailyReportWithPhotos[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [reportDate, setReportDate] = useState(getTodayDate);
  const [workDescription, setWorkDescription] = useState("");
  const [progressInput, setProgressInput] = useState("");
  const [issues, setIssues] = useState("");
  const [photos, setPhotos] = useState<SitePhoto[]>([]);
  const [pin, setPin] = useState<ReportPin | null>(null);
  const [locating, setLocating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [choosingPhotos, setChoosingPhotos] = useState(false);

  const fetchFirstPage = useCallback(
    () => getDailyReports(projectId, 0, PAGE_SIZE),
    [projectId],
  );

  useEffect(() => {
    if (offlineOnly) return;
    let active = true;

    fetchFirstPage()
      .then((page) => {
        if (active) {
          setReports(page.reports);
          setOffset(page.reports.length);
          setHasMore(page.hasMore);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(getErrorMessage(cause));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [fetchFirstPage, offlineOnly]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const page = await fetchFirstPage();
      setReports(page.reports);
      setOffset(page.reports.length);
      setHasMore(page.hasMore);
    } catch (cause) {
      setLoadError(getErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [fetchFirstPage]);

  function resetForm() {
    setDraftId(undefined);
    setConfirmDiscard(false);
    setReportDate(getTodayDate());
    setWorkDescription("");
    setProgressInput("");
    setIssues("");
    setPhotos([]);
    setPin(null);
    setFormError(null);
    setPhotoError(null);
  }

  async function openReport() {
    setOpening(true);
    setNotice("");
    try {
      resetForm();
      const draft =
        user && supportsDrafts ? await readDraft(user, projectId) : null;
      if (draft) {
        setDraftId(draft.id);
        setReportDate(draft.reportDate);
        setWorkDescription(draft.workDescription);
        setIssues(draft.issues);
        setProgressInput(draft.progressInput);
        setPhotos(
          draft.images.map((base64) => ({
            base64,
            uri: "data:image/jpeg;base64," + base64,
          })),
        );
      }
      setFormVisible(true);
    } catch {
      setNotice(
        "Drafti nuk u hap. Kontrollo hapësirën në telefon ose pastro draftet te Llogaria.",
      );
    } finally {
      setOpening(false);
    }
  }

  async function keepDraft() {
    if (!user || saving) return;
    setSaving(true);
    try {
      await saveDraft(user, projectId, {
        id: draftId ?? randomUUID(),
        reportDate,
        workDescription,
        issues,
        progressInput,
        images: photos.map((p) => p.base64),
      });
      setFormVisible(false);
      resetForm();
      setNotice(
        "Drafti u ruajt në këtë telefon. Hape te Raportet ditore kur të kesh internet për ta dërguar.",
      );
    } catch {
      setFormError("Drafti nuk u ruajt. Kontrollo hapësirën në telefon.");
    } finally {
      setSaving(false);
    }
  }

  function discardDraft() {
    if (!user || !draftId) return;
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    try {
      deleteDraft(user, projectId);
      resetForm();
      setFormVisible(false);
      setNotice("Drafti i këtij projekti u fshi nga telefoni.");
    } catch {
      setFormError("Drafti nuk u fshi. Provo përsëri.");
    }
  }

  async function choosePhotos(camera = false) {
    setPhotoError(null);
    setChoosingPhotos(true);
    try {
      const picked = await pickSitePhotos(camera, MAX_PHOTOS - photos.length);
      setPhotos((current) => [...current, ...picked].slice(0, MAX_PHOTOS));
    } catch (e) {
      setPhotoError(getErrorMessage(e));
    } finally {
      setChoosingPhotos(false);
    }
  }
  async function locate() {
    setFormError(null);
    setLocating(true);
    setPin(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setFormError(
          "Lejo vendndodhjen gjatë përdorimit te cilësimet ose kontakto administratorin.",
        );
        return;
      }
      const { coords } = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), 20000);
        }),
      ]);
      setPin({
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy_m: coords.accuracy,
      });
    } catch {
      setFormError(
        "Vendndodhja nuk u gjet. Kontrollo GPS-in dhe provo përsëri.",
      );
    } finally {
      clearTimeout(timer);
      setLocating(false);
    }
  }
  async function loadMoreReports() {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    setLoadError(null);

    try {
      const page = await getDailyReports(projectId, offset, PAGE_SIZE);
      setReports((current) => mergeHistory(current, page.reports));
      setOffset(offset + page.reports.length);
      setHasMore(page.hasMore);
    } catch (cause) {
      setLoadError(getErrorMessage(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  async function submitReport() {
    if (saving || locating || choosingPhotos) return;
    if (requireLocation && !pin) {
      setFormError("Shto vendndodhjen e kërkuar nga administratori.");
      return;
    }
    if (reportDate > getTodayDate()) {
      setFormError("Raporti nuk mund të ketë datë të ardhshme.");
      return;
    }
    const normalizedWorkDescription = workDescription.trim();
    const normalizedIssues = issues.trim();
    const progress = progressInput.trim() === "" ? null : Number(progressInput);

    if (progress !== null && !/^\d{1,3}$/.test(progressInput.trim())) {
      setFormError("Shkruaj progresin si numër të plotë.");
      return;
    }
    if (!isValidReportDate(reportDate)) {
      setFormError("Shkruaj një datë të vlefshme në formatin YYYY-MM-DD.");
      return;
    }

    if (!normalizedWorkDescription) {
      setFormError("Përshkruaj punën e kryer në kantier.");
      return;
    }

    if (
      progress !== null &&
      (!Number.isInteger(progress) || progress < 0 || progress > 100)
    ) {
      setFormError("Progresi duhet të jetë numër i plotë nga 0 deri në 100.");
      return;
    }

    if (
      normalizedWorkDescription.length > 5000 ||
      normalizedIssues.length > 5000
    ) {
      setFormError(
        "Përshkrimi i punës dhe problemet mund të kenë deri në 5 000 karaktere secila.",
      );
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      const outcome = await createDailyReport({
        draftId,
        projectId,
        reportDate,
        workDescription: normalizedWorkDescription,
        progressPercent: progress,
        pin,
        issues: normalizedIssues || null,
        photos: photos.map((photo) => ({ base64: photo.base64 ?? "" })),
      });
      if (outcome === "already-saved") {
        setNotice(
          "Ky draft është dërguar më parë. Kontrollo historikun. Kopja lokale ruhet derisa ta fshish.",
        );
        setFormVisible(false);
        resetForm();
        void loadReports();
        return;
      }
      setNotice("Raporti u dërgua.");
      if (user && draftId) {
        try {
          deleteDraft(user, projectId);
        } catch {
          setNotice("Raporti u dërgua. Fshi kopjen lokale te Llogaria.");
        }
      }
      setFormVisible(false);
      resetForm();
      void loadReports();
    } catch (cause) {
      setFormError(getErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Raportet ditore</Text>
          <Text style={styles.subtitle}>{projectName}</Text>
        </View>
        <View style={styles.headerActions}>
          {!offlineOnly && (
            <Pressable
              accessibilityLabel="Rifresko raportet ditore"
              accessibilityRole="button"
              disabled={loading || loadingMore}
              onPress={() => void loadReports()}
              style={({ pressed }) => [
                styles.refreshButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.refreshButtonText}>Rifresko</Text>
            </Pressable>
          )}
          {!archived && (
            <Pressable
              accessibilityRole="button"
              disabled={opening || (!offlineOnly && (loading || loadingMore))}
              onPress={() => void openReport()}
              style={({ pressed }) => [
                styles.addButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.addButtonText}>
                {opening
                  ? "Po hapet…"
                  : offlineOnly
                    ? "Hap draftin"
                    : "+ Raport i ri"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={styles.mutedText}>
          {notice}
        </Text>
      )}
      {!offlineOnly && (
        <ReportExport projectId={projectId} name={projectName} demo={demo} />
      )}
      {supportsDrafts && !archived && (
        <Text style={styles.mutedText}>
          Nëse ke ruajtur një draft për këtë projekt, formulari e hap
          automatikisht.
        </Text>
      )}

      {offlineOnly ? null : loading && reports.length === 0 ? (
        <View style={styles.state}>
          <ActivityIndicator color={styles.colors.accent} />
          <Text style={styles.mutedText}>Raportet po ngarkohen...</Text>
        </View>
      ) : loadError && reports.length === 0 ? (
        <View style={styles.state}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadReports()}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Provo përsëri</Text>
          </Pressable>
        </View>
      ) : reports.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Ende nuk ka raporte</Text>
          <Text style={styles.mutedText}>
            Krijo raportin e parë për të regjistruar punën në kantier,
            progresin, problemet dhe fotografitë. Shpenzimet regjistrohen
            veçmas.
          </Text>
        </View>
      ) : (
        <View style={styles.reportList}>
          {reports.map((report) => (
            <ReportCard key={report.id} report={report} styles={styles} />
          ))}
        </View>
      )}

      {loadError && reports.length > 0 && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {loadError}
        </Text>
      )}

      {hasMore && (
        <Pressable
          accessibilityRole="button"
          disabled={loadingMore || loading}
          onPress={() => void loadMoreReports()}
          style={({ pressed }) => [
            styles.loadMoreButton,
            pressed && styles.pressed,
          ]}
        >
          {loadingMore ? (
            <ActivityIndicator color={styles.colors.accent} />
          ) : (
            <Text style={styles.loadMoreText}>Raporte më të hershme</Text>
          )}
        </Pressable>
      )}

      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!saving && !choosingPhotos && !locating) {
            setFormVisible(false);
          }
        }}
        transparent
        visible={formVisible}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.formSheet}>
            <FormScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formTitle}>
                {draftId ? "Drafti i raportit" : "Raport i ri ditor"}
              </Text>
              <Text style={styles.formNotice}>
                {projectName} ·{" "}
                {offlineOnly
                  ? "Vetëm në këtë telefon. GPS-i merret kur dërgon raportin."
                  : "Regjistro shpenzimet veçmas te regjistri financiar."}
              </Text>

              <FormField
                label="Data e raportit (YYYY-MM-DD)"
                value={reportDate}
                onChangeText={setReportDate}
                styles={styles}
                maxLength={10}
                placeholder={getTodayDate()}
              />
              <FormField
                label="Puna e kryer *"
                value={workDescription}
                onChangeText={setWorkDescription}
                styles={styles}
                multiline
                maxLength={5000}
                placeholder="Përshkruaj punën e kryer në kantier"
              />
              <FormField
                label="Progresi i projektit pas këtij raporti (%)"
                value={progressInput}
                onChangeText={setProgressInput}
                styles={styles}
                keyboardType="number-pad"
                maxLength={3}
                placeholder="Opsionale, 0–100"
              />
              <FormField
                label="Probleme ose vonesa"
                value={issues}
                onChangeText={setIssues}
                styles={styles}
                multiline
                maxLength={5000}
                placeholder="Opsionale"
              />

              {requireLocation && !offlineOnly && (
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>
                    Vendndodhja e raportimit *
                  </Text>
                  <Text style={styles.mutedText}>
                    Administratori e kërkon këtë pikë. Vendndodhja merret një
                    herë me lejen tënde dhe ruhet kur dërgon raportin. E shihni
                    vetëm ti dhe administratorët.
                  </Text>
                  {pin && (
                    <Text style={styles.fieldLabel}>
                      {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}{" "}
                      {pin.accuracy_m !== null
                        ? "± " + Math.round(pin.accuracy_m) + " m"
                        : ""}
                    </Text>
                  )}
                  <Pressable
                    disabled={locating || saving}
                    accessibilityRole="button"
                    style={styles.photoButton}
                    onPress={() => void locate()}
                  >
                    <Text style={styles.photoButtonText}>
                      {locating
                        ? "Po kërkohet…"
                        : pin
                          ? "Përditëso pikën"
                          : "Shto vendndodhjen"}
                    </Text>
                  </Pressable>
                </View>
              )}
              <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
                Fotot e kantierit · {photos.length}/{MAX_PHOTOS}
              </Text>
              <Text style={styles.photoHint}>
                Fotot përgatiten si JPG, deri në 8 MB secila.
              </Text>
              <View style={styles.photoHeader}>
                {choosingPhotos ? (
                  <ActivityIndicator color={styles.colors.accent} />
                ) : (
                  photos.length < MAX_PHOTOS && (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={saving}
                        onPress={() => void choosePhotos(true)}
                        style={styles.photoButton}
                      >
                        <Text style={styles.photoButtonText}>Bëj foto</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={saving}
                        onPress={() => void choosePhotos()}
                        style={styles.photoButton}
                      >
                        <Text style={styles.photoButtonText}>Nga galeria</Text>
                      </Pressable>
                    </>
                  )
                )}
              </View>
              {photos.length > 0 && (
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.photoList}
                  showsHorizontalScrollIndicator={false}
                >
                  {photos.map((photo, index) => (
                    <View key={index} style={styles.photoTile}>
                      <Image
                        accessibilityLabel={`Fotografia e zgjedhur ${index + 1}`}
                        source={{ uri: photo.uri }}
                        style={styles.photoPreview}
                      />
                      <Pressable
                        accessibilityLabel={`Hiq fotografinë ${index + 1}`}
                        accessibilityRole="button"
                        onPress={() =>
                          setPhotos((current) =>
                            current.filter(
                              (_, photoIndex) => photoIndex !== index,
                            ),
                          )
                        }
                        style={styles.removePhotoButton}
                      >
                        <Text style={styles.removePhotoText}>×</Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              )}
              {photoError && (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {photoError}
                </Text>
              )}
              {formError && (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {formError}
                </Text>
              )}

              {supportsDrafts && (
                <>
                  <Text style={styles.photoHint}>
                    Një draft për projekt, me foto dhe pa GPS. Ruajtja
                    zëvendëson kopjen e mëparshme.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || choosingPhotos || locating}
                    onPress={() => void keepDraft()}
                    style={styles.photoButton}
                  >
                    <Text style={styles.photoButtonText}>
                      Ruaj draftin në telefon
                    </Text>
                  </Pressable>
                  {draftId && (
                    <Pressable
                      accessibilityRole="button"
                      disabled={saving || choosingPhotos || locating}
                      style={{ paddingVertical: 14 }}
                      onPress={discardDraft}
                    >
                      <Text style={styles.errorText}>
                        {confirmDiscard
                          ? "Konfirmo fshirjen e draftit dhe fotove lokale"
                          : "Fshi draftin e këtij projekti"}
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
              <View style={styles.formActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={saving || choosingPhotos || locating}
                  onPress={() => setFormVisible(false)}
                  style={styles.cancelButton}
                >
                  <Text style={styles.cancelText}>Anulo</Text>
                </Pressable>
                {!offlineOnly && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || choosingPhotos || locating}
                    onPress={() => void submitReport()}
                    style={[
                      styles.saveButton,
                      (saving || choosingPhotos) && styles.disabledButton,
                    ]}
                  >
                    {saving ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.saveButtonText}>Ruaj raportin</Text>
                    )}
                  </Pressable>
                )}
              </View>
            </FormScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ReportCard({
  report,
  styles,
}: {
  report: DailyReportWithPhotos;
  styles: ReturnType<typeof createStyles>;
}) {
  const [mapError, setMapError] = useState(false);
  const pin = report.pin;
  return (
    <View style={styles.reportCard}>
      <View style={styles.reportHeader}>
        <Text style={styles.reportDate}>
          {formatProjectDate(report.report_date)}
        </Text>
        <Text style={styles.createdAt}>
          {formatCreatedAt(report.created_at)}
        </Text>
      </View>
      <Text style={styles.createdAt}>Dërgoi: {report.authorName}</Text>
      <Text style={styles.workDescription}>{report.work_description}</Text>
      {report.progress_percent !== null && (
        <View style={styles.metrics}>
          <Metric
            label="Progresi i përgjithshëm"
            value={`${report.progress_percent}%`}
            styles={styles}
          />
        </View>
      )}
      {pin && (
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            void Linking.openURL(
              "https://www.google.com/maps/search/?api=1&query=" +
                pin.latitude +
                "," +
                pin.longitude,
            ).catch(() => setMapError(true))
          }
        >
          <Text style={styles.photoButtonText}>
            Hap në Google Maps · {pin.latitude.toFixed(5)},{" "}
            {pin.longitude.toFixed(5)}{" "}
            {pin.accuracy_m !== null
              ? "± " + Math.round(pin.accuracy_m) + " m"
              : ""}
          </Text>
          {mapError && <Text style={styles.errorText}>Harta nuk u hap.</Text>}
        </Pressable>
      )}
      {report.issues && (
        <View style={styles.issueBox}>
          <Text style={styles.issueLabel}>Probleme ose vonesa</Text>
          <Text style={styles.issueText}>{report.issues}</Text>
        </View>
      )}
      {report.photos.length > 0 && (
        <View style={styles.reportPhotos}>
          {report.photos.map((photo, index) => (
            <PrivatePhoto
              key={`${index}:${photo.url ?? photo.path}`}
              photo={photo}
              label={`Fotografia e raportit ditor ${index + 1}`}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function Metric({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  styles,
  multiline = false,
  keyboardType = "default",
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  styles: ReturnType<typeof createStyles>;
  multiline?: boolean;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder ?? label}
        placeholderTextColor={styles.colors.placeholder}
        style={[styles.input, multiline && styles.multilineInput]}
        value={value}
      />
    </View>
  );
}

function createStyles(isDark: boolean) {
  const colors = {
    background: isDark ? "#0e151d" : "#f4f7fa",
    surface: isDark ? "#17212b" : "#ffffff",
    elevated: isDark ? "#202d39" : "#f7f9fc",
    text: isDark ? "#f1f5f9" : "#182433",
    muted: isDark ? "#a4b1bf" : "#68788a",
    placeholder: isDark ? "#8291a0" : "#8996a3",
    border: isDark ? "#334250" : "#e4eaf0",
    accent: isDark ? "#8cb8e7" : "#355d86",
    accentSurface: isDark ? "#26394b" : "#edf3f9",
    error: isDark ? "#ff9d91" : "#a33b32",
  };

  return {
    colors,
    ...StyleSheet.create({
      panel: {
        padding: 18,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 18,
        backgroundColor: colors.surface,
      },
      header: {
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 12,
      },
      headerCopy: { minWidth: 0 },
      headerActions: {
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "flex-end",
        gap: 7,
      },
      title: { color: colors.text, fontSize: 21, fontWeight: "700" },
      subtitle: { marginTop: 5, color: colors.muted, fontSize: 13 },
      refreshButton: {
        minHeight: 40,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
      },
      refreshButtonText: {
        color: colors.accent,
        fontSize: 12,
        fontWeight: "600",
      },
      addButton: {
        minHeight: 40,
        justifyContent: "center",
        paddingHorizontal: 11,
        borderRadius: 10,
        backgroundColor: "#355d86",
      },
      addButtonText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
      pressed: { opacity: 0.72 },
      state: { alignItems: "center", paddingVertical: 28 },
      mutedText: { color: colors.muted, fontSize: 13, lineHeight: 20 },
      errorText: {
        marginTop: 12,
        color: colors.error,
        fontSize: 13,
        lineHeight: 19,
      },
      retryButton: {
        marginTop: 12,
        paddingHorizontal: 15,
        paddingVertical: 9,
        borderRadius: 9,
        backgroundColor: "#355d86",
      },
      retryButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
      emptyState: {
        marginTop: 20,
        padding: 16,
        borderRadius: 14,
        backgroundColor: colors.background,
      },
      emptyTitle: {
        marginBottom: 6,
        color: colors.text,
        fontSize: 16,
        fontWeight: "700",
      },
      reportList: { marginTop: 18, gap: 12 },
      reportCard: {
        padding: 14,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        backgroundColor: colors.surface,
      },
      reportHeader: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 6,
      },
      reportDate: { color: colors.text, fontSize: 14, fontWeight: "700" },
      createdAt: { color: colors.muted, fontSize: 11 },
      workDescription: {
        marginTop: 10,
        color: colors.text,
        fontSize: 14,
        lineHeight: 21,
      },
      metrics: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginTop: 12,
      },
      metric: {
        minWidth: 120,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 10,
        backgroundColor: colors.elevated,
      },
      metricLabel: { color: colors.muted, fontSize: 11 },
      metricValue: {
        marginTop: 4,
        color: colors.text,
        fontSize: 14,
        fontWeight: "700",
      },
      issueBox: {
        marginTop: 12,
        padding: 11,
        borderRadius: 10,
        backgroundColor: colors.accentSurface,
      },
      issueLabel: {
        marginBottom: 4,
        color: colors.accent,
        fontSize: 11,
        fontWeight: "700",
      },
      issueText: { color: colors.text, fontSize: 13, lineHeight: 19 },
      reportPhotos: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginTop: 12,
      },
      loadMoreButton: {
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        marginTop: 14,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
      },
      loadMoreText: { color: colors.accent, fontSize: 13, fontWeight: "600" },
      modalBackdrop: {
        flex: 1,
        justifyContent: "flex-end",
        backgroundColor: "rgba(4, 10, 18, 0.58)",
      },
      formSheet: {
        maxHeight: "92%",
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        backgroundColor: colors.surface,
      },
      formContent: { padding: 20, paddingBottom: 36 },
      formTitle: { color: colors.text, fontSize: 21, fontWeight: "700" },
      formNotice: {
        marginTop: 8,
        marginBottom: 8,
        color: colors.muted,
        fontSize: 12,
        lineHeight: 18,
      },
      field: { marginTop: 12 },
      fieldLabel: {
        marginBottom: 6,
        color: colors.muted,
        fontSize: 13,
        fontWeight: "600",
      },
      input: {
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        color: colors.text,
        backgroundColor: colors.surface,
        fontSize: 14,
      },
      multilineInput: { minHeight: 88, textAlignVertical: "top" },
      photoHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 16,
      },
      photoHint: { color: colors.muted, fontSize: 11, lineHeight: 16 },
      photoButton: {
        minHeight: 40,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 11,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
      },
      photoButtonText: {
        color: colors.accent,
        fontSize: 12,
        fontWeight: "600",
      },
      disabledButton: { opacity: 0.55 },
      photoList: { gap: 9, paddingTop: 12 },
      photoTile: { position: "relative" },
      photoPreview: { width: 88, height: 88, borderRadius: 10 },
      removePhotoButton: {
        position: "absolute",
        top: 4,
        right: 4,
        width: 24,
        height: 24,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: "rgba(10, 15, 20, 0.78)",
      },
      removePhotoText: {
        color: "#ffffff",
        fontSize: 19,
        lineHeight: 22,
        fontWeight: "600",
      },
      formActions: {
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: 10,
        marginTop: 20,
      },
      cancelButton: {
        minHeight: 46,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
        borderRadius: 10,
        backgroundColor: colors.elevated,
      },
      cancelText: { color: colors.text, fontSize: 13, fontWeight: "600" },
      saveButton: {
        minHeight: 46,
        minWidth: 130,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
        borderRadius: 10,
        backgroundColor: "#355d86",
      },
      saveButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
    }),
  };
}
