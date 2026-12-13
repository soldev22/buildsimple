"use client";

import Image from "next/image";
import { signIn as authSignIn, signOut as authSignOut } from "next-auth/react";
import {
  ChangeEvent,
  forwardRef,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { PhotoMeasurementEvidence } from "@/lib/project-pricing";

type Point = {
  x: number;
  y: number;
};

type DimensionLine = {
  id: string;
  start: Point;
  end: Point;
};

type LocalPhoto = {
  id: string;
  name: string;
  url: string;
  file?: File;
  blobName?: string;
  width: number;
  height: number;
  calibration: DimensionLine | null;
  calibrationMm: string;
  measurements: DimensionLine[];
};

type DrawingMode = "calibrate" | "measure";

type CloudSession = {
  email: string;
  role: "builder" | "client" | "platformAdministrator";
};

type SavedProject = {
  id: string;
  enquiryId: string;
  ownerEmail: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

type SavedEnquiry = {
  id: string;
  ownerEmail: string;
  name: string;
  projectType: string;
  location: string;
  reportUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type PhotoDimensionerHandle = {
  saveToProject: (enquiryId: string) => Promise<void>;
  selectPhotoByName: (name: string) => void;
  addPhotoFile: (file: File) => Promise<void>;
  openProjectPhoto: (enquiryId: string, name: string) => Promise<void>;
  getMeasurementEvidence: () => PhotoMeasurementEvidence[];
};

type PhotoDimensionerProps = {
  embedded?: boolean;
  initialFiles?: File[];
  initialFile?: File;
  initialPhotoName?: string | null;
  onMeasurementEvidenceChange?: (evidence: PhotoMeasurementEvidence[]) => void;
};

type StoredPhoto = Omit<LocalPhoto, "url" | "file"> & {
  blobName: string;
  readUrl?: string;
};

type StoredProjectData = {
  version: 1;
  photos: StoredPhoto[];
};

const maximumPhotoSize = 5 * 1024 * 1024;

function lineLength(line: DimensionLine) {
  return Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
}

function loadPhoto(file: File): Promise<LocalPhoto> {
  const url = URL.createObjectURL(file);

  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => {
      resolve({
        id: crypto.randomUUID(),
        name: file.name,
        url,
        file,
        width: image.naturalWidth,
        height: image.naturalHeight,
        calibration: null,
        calibrationMm: "",
        measurements: [],
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name} could not be opened by this browser.`));
    };
    image.src = url;
  });
}

function formatMillimetres(value: number) {
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 1 : 2)} m`;
  }
  return `${Math.round(value)} mm`;
}

const PhotoDimensioner = forwardRef<
  PhotoDimensionerHandle,
  PhotoDimensionerProps
>(function PhotoDimensioner(
  {
    embedded = false,
    initialFile,
    initialFiles,
    initialPhotoName,
    onMeasurementEvidenceChange,
  },
  ref,
) {
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<DrawingMode>("calibrate");
  const [draftLine, setDraftLine] = useState<DimensionLine | null>(null);
  const [error, setError] = useState("");
  const [session, setSession] = useState<CloudSession | null>(null);
  const [authMessage, setAuthMessage] = useState("");
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [enquiries, setEnquiries] = useState<SavedEnquiry[]>([]);
  const [enquiryId, setEnquiryId] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("My dimension project");
  const [cloudMessage, setCloudMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const photoUrls = useRef<Set<string>>(new Set());
  const loadedInitialFiles = useRef<File[]>([]);
  const draftLineRef = useRef<DimensionLine | null>(null);
  const modeRef = useRef<DrawingMode>("calibrate");
  const evidenceChangeRef = useRef(onMeasurementEvidenceChange);

  const selectedPhoto =
    photos.find((photo) => photo.id === selectedId) ?? null;
  const calibrationValue = Number(selectedPhoto?.calibrationMm ?? "");
  const calibrationPixels = selectedPhoto?.calibration
    ? lineLength(selectedPhoto.calibration)
    : 0;
  const millimetresPerPixel =
    calibrationValue > 0 && calibrationPixels > 0
      ? calibrationValue / calibrationPixels
      : null;

  useEffect(() => {
    evidenceChangeRef.current = onMeasurementEvidenceChange;
  }, [onMeasurementEvidenceChange]);

  useEffect(() => {
    const evidence = photos.map((photo) => {
      const referenceMm = Number(photo.calibrationMm);
      return {
        originalName: photo.file?.name ?? photo.name,
        hasReference:
          Boolean(photo.calibration) &&
          Number.isFinite(referenceMm) &&
          referenceMm > 0,
        referenceMm:
          Number.isFinite(referenceMm) && referenceMm > 0 ? referenceMm : null,
        measurementCount: photo.measurements.length,
      };
    });
    evidenceChangeRef.current?.(evidence);
  }, [photos]);
  useEffect(
    () => () => {
      photoUrls.current.forEach((url) => URL.revokeObjectURL(url));
      photoUrls.current.clear();
    },
    [],
  );
  useEffect(() => {
    const files = initialFile
      ? [initialFile]
      : initialFiles ?? [];
    if (!embedded || files.length === 0) {
      return;
    }
    if (
      files.length === loadedInitialFiles.current.length &&
      files.every(
        (file, index) => file === loadedInitialFiles.current[index],
      )
    ) {
      return;
    }
    let cancelled = false;

    async function loadInitialFiles() {
      try {
        const loaded = await Promise.all(files.map(loadPhoto));
        if (cancelled) {
          loaded.forEach((photo) => URL.revokeObjectURL(photo.url));
          return;
        }
        loadedInitialFiles.current = files;
        loaded.forEach((photo) => photoUrls.current.add(photo.url));
        setPhotos(loaded);
        setSelectedId(loaded[0]?.id ?? null);
        setError("");
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "The project images could not be opened for scaling.",
          );
        }
      }
    }

    void loadInitialFiles();
    return () => {
      cancelled = true;
    };
  }, [embedded, initialFile, initialFiles]);

  useEffect(() => {
    if (!initialPhotoName) {
      return;
    }
    const selected = photos.find((photo) => photo.name === initialPhotoName);
    if (selected) {
      setSelectedId(selected.id);
      cancelLine();
      setDrawingMode("calibrate");
    }
  }, [initialPhotoName, photos]);

  useEffect(() => {
    async function initializeSession() {
      try {
        const response = await fetch("/api/dimension-auth/session");
        const result = (await response.json()) as {
          session?: CloudSession | null;
        };
        const activeSession = result.session ?? null;
        setSession(activeSession);
        if (activeSession && !embedded) {
          const [projectsResponse, enquiriesResponse] = await Promise.all([
            fetch("/api/dimension-projects"),
            fetch("/api/project-enquiries"),
          ]);
          const projectsResult = (await projectsResponse.json()) as {
            projects?: SavedProject[];
            error?: string;
          };
          const enquiriesResult = (await enquiriesResponse.json()) as {
            enquiries?: SavedEnquiry[];
            error?: string;
          };
          if (!projectsResponse.ok || !projectsResult.projects) {
            throw new Error(
              projectsResult.error ?? "Saved projects could not be loaded.",
            );
          }
          if (!enquiriesResponse.ok || !enquiriesResult.enquiries) {
            throw new Error(
              enquiriesResult.error ??
                "BuildSimple projects could not be loaded.",
            );
          }
          setProjects(projectsResult.projects);
          setEnquiries(enquiriesResult.enquiries);
          setEnquiryId(enquiriesResult.enquiries[0]?.id ?? "");
        }
      } catch (sessionError) {
        console.error("Unable to load the dimension session.", sessionError);
        setAuthMessage("Saved projects are temporarily unavailable.");
      }
    }

    void initializeSession();
  }, [embedded]);

  async function loadProjects() {
    const response = await fetch("/api/dimension-projects");
    const result = (await response.json()) as {
      projects?: SavedProject[];
      error?: string;
    };
    if (!response.ok || !result.projects) {
      throw new Error(result.error ?? "Saved projects could not be loaded.");
    }
    setProjects(result.projects);
  }

  function setDrawingMode(nextMode: DrawingMode) {
    modeRef.current = nextMode;
    setMode(nextMode);
  }

  async function addPhotoFiles(files: File[]) {
    const accepted = files.filter((file) => {
      if (!file.type.startsWith("image/")) {
        return false;
      }
      if (file.size > maximumPhotoSize) {
        setError(`${file.name} is larger than 5 MB.`);
        return false;
      }
      return true;
    });

    try {
      const loaded = await Promise.all(accepted.map(loadPhoto));
      loaded.forEach((photo) => photoUrls.current.add(photo.url));
      setPhotos((current) => [...current, ...loaded]);
      setSelectedId((current) => current ?? loaded[0]?.id ?? null);
      if (loaded.length > 0) {
        setError("");
      }
      return loaded;
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "The selected photo could not be opened.",
      );
      return [];
    }
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    await addPhotoFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function selectPhoto(id: string) {
    setSelectedId(id);
    cancelLine();
    setDrawingMode("calibrate");
    setError("");
  }

  function removePhoto(id: string) {
    setPhotos((current) => {
      const removed = current.find((photo) => photo.id === id);
      const remaining = current.filter((photo) => photo.id !== id);
      if (removed && photoUrls.current.has(removed.url)) {
        URL.revokeObjectURL(removed.url);
        photoUrls.current.delete(removed.url);
      }
      if (selectedId === id) {
        setSelectedId(remaining[0]?.id ?? null);
        draftLineRef.current = null;
        setDraftLine(null);
      }
      return remaining;
    });
  }

  function pointFromEvent(event: ReactPointerEvent<SVGSVGElement>) {
    if (!selectedPhoto) {
      return null;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * selectedPhoto.width,
      y: ((event.clientY - bounds.top) / bounds.height) * selectedPhoto.height,
    };
  }

  function startLine(event: ReactPointerEvent<SVGSVGElement>) {
    const point = pointFromEvent(event);
    if (!point) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const line = {
      id: crypto.randomUUID(),
      start: point,
      end: point,
    };
    draftLineRef.current = line;
    setDraftLine(line);
  }

  function moveLine(event: ReactPointerEvent<SVGSVGElement>) {
    const point = pointFromEvent(event);
    if (!point || !draftLineRef.current) {
      return;
    }
    const line = { ...draftLineRef.current, end: point };
    draftLineRef.current = line;
    setDraftLine(line);
  }

  function finishLine(event: ReactPointerEvent<SVGSVGElement>) {
    const point = pointFromEvent(event);
    const currentLine = draftLineRef.current;
    draftLineRef.current = null;
    if (!point || !currentLine || !selectedPhoto) {
      cancelLine();
      return;
    }

    const completedLine = { ...currentLine, end: point };
    setDraftLine(null);
    if (lineLength(completedLine) < Math.min(selectedPhoto.width, selectedPhoto.height) * 0.02) {
      setError("Draw a longer line between two clear points.");
      return;
    }

    if (modeRef.current === "measure" && !millimetresPerPixel) {
      setError("Set a reference line and enter its known size first.");
      return;
    }

    setPhotos((current) =>
      current.map((photo) => {
        if (photo.id !== selectedPhoto.id) {
          return photo;
        }
        return modeRef.current === "calibrate"
          ? { ...photo, calibration: completedLine, measurements: [] }
          : {
              ...photo,
              measurements: [...photo.measurements, completedLine],
            };
      }),
    );
    setError("");
  }

  function cancelLine() {
    draftLineRef.current = null;
    setDraftLine(null);
  }

  function clearDimensions() {
    if (!selectedPhoto) {
      return;
    }
    setPhotos((current) =>
      current.map((photo) =>
        photo.id === selectedPhoto.id
          ? {
              ...photo,
              calibration: null,
              calibrationMm: "",
              measurements: [],
            }
          : photo,
      ),
    );
    setDraftLine(null);
    setDrawingMode("calibrate");
  }

  function removeMeasurement(id: string) {
    if (!selectedPhoto) {
      return;
    }
    setPhotos((current) =>
      current.map((photo) =>
        photo.id === selectedPhoto.id
          ? {
              ...photo,
              measurements: photo.measurements.filter(
                (measurement) => measurement.id !== id,
              ),
            }
          : photo,
      ),
    );
  }

  async function beginSignIn() {
    setAuthMessage("");
    try {
      await authSignIn(
        "microsoft-entra-id",
        {
          redirectTo: "/plan-project",
        },
        {
          prompt: "login",
        },
      );
    } catch (signInError) {
      setAuthMessage(
        signInError instanceof Error
          ? signInError.message
          : "Secure sign-in could not be started.",
      );
    }
  }

  async function signOut() {
    const fallbackResponse = await fetch("/api/dimension-auth/session", {
      method: "DELETE",
    });
    if (!fallbackResponse.ok) {
      setAuthMessage("Sign-out could not be completed. Please try again.");
      return;
    }
    await authSignOut({ redirectTo: "/plan-project" });
  }

  async function uploadCloudPhoto(
    photo: LocalPhoto,
    currentProjectId: string,
  ) {
    if (photo.blobName) {
      return photo.blobName;
    }
    if (!photo.file) {
      throw new Error(`${photo.name} is no longer available on this device.`);
    }
    const prepareResponse = await fetch("/api/dimension-projects/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: currentProjectId,
        photoId: photo.id,
        fileName: photo.file.name,
        contentType: photo.file.type,
        size: photo.file.size,
      }),
    });
    const prepared = (await prepareResponse.json()) as {
      blobName?: string;
      uploadUrl?: string;
      error?: string;
    };
    if (!prepareResponse.ok || !prepared.blobName || !prepared.uploadUrl) {
      throw new Error(prepared.error ?? `${photo.name} could not be prepared.`);
    }
    const uploadResponse = await fetch(prepared.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": photo.file.type,
        "x-ms-blob-type": "BlockBlob",
      },
      body: photo.file,
    });
    if (!uploadResponse.ok) {
      throw new Error(`${photo.name} could not be uploaded.`);
    }
    return prepared.blobName;
  }

  async function persistProject(targetEnquiryId: string) {
    if (!session) {
      throw new Error("Sign in before saving this project.");
    }
    if (photos.length === 0) {
      return;
    }
    if (!targetEnquiryId) {
      throw new Error("Choose the BuildSimple project these photos belong to.");
    }

    setIsSaving(true);
    setCloudMessage("");
    const currentProjectId = projectId ?? crypto.randomUUID();
    try {
      const storedPhotos: StoredPhoto[] = [];
      for (const photo of photos) {
        storedPhotos.push({
          id: photo.id,
          name: photo.name,
          blobName: await uploadCloudPhoto(photo, currentProjectId),
          width: photo.width,
          height: photo.height,
          calibration: photo.calibration,
          calibrationMm: photo.calibrationMm,
          measurements: photo.measurements,
        });
      }
      const data: StoredProjectData = { version: 1, photos: storedPhotos };
      const response = await fetch("/api/dimension-projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: currentProjectId,
          enquiryId: targetEnquiryId,
          name: projectName,
          data,
        }),
      });
      const result = (await response.json()) as {
        project?: { id: string };
        error?: string;
      };
      if (!response.ok || !result.project) {
        throw new Error(result.error ?? "The project could not be saved.");
      }
      setPhotos((current) =>
        current.map((photo) => {
          const stored = storedPhotos.find((item) => item.id === photo.id);
          return stored ? { ...photo, blobName: stored.blobName } : photo;
        }),
      );
      setProjectId(result.project.id);
      setEnquiryId(targetEnquiryId);
      setCloudMessage("Project saved securely.");
      if (!embedded) {
        await loadProjects();
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function saveProject() {
    try {
      await persistProject(enquiryId);
    } catch (saveError) {
      setCloudMessage(
        saveError instanceof Error
          ? saveError.message
          : "The project could not be saved.",
      );
    }
  }

  useImperativeHandle(
    ref,
    () => ({
      saveToProject: persistProject,
      selectPhotoByName: (name: string) => {
        const photo = photos.find((item) => item.name === name);
        if (photo) {
          selectPhoto(photo.id);
        }
      },
      addPhotoFile: async (file: File) => {
        const existing = photos.find((photo) => photo.name === file.name);
        if (existing) {
          selectPhoto(existing.id);
          return;
        }
        const loaded = await addPhotoFiles([file]);
        if (loaded[0]) {
          selectPhoto(loaded[0].id);
        }
      },
      openProjectPhoto: async (enquiryId: string, name: string) => {
        const response = await fetch("/api/dimension-projects");
        const result = (await response.json()) as {
          projects?: SavedProject[];
          error?: string;
        };
        if (!response.ok || !result.projects) {
          throw new Error(
            result.error ?? "Saved measurement projects could not be loaded.",
          );
        }
        const project = result.projects.find(
          (item) => item.enquiryId === enquiryId,
        );
        if (!project) {
          const enquiryResponse = await fetch(
            `/api/project-enquiries?id=${encodeURIComponent(enquiryId)}`,
          );
          const enquiryResult = (await enquiryResponse.json()) as {
            enquiry?: {
              data: {
                photos: {
                  originalName: string;
                  contentType: string;
                  readUrl: string;
                }[];
              };
            };
            error?: string;
          };
          const sourcePhoto = enquiryResult.enquiry?.data.photos.find(
            (photo) => photo.originalName === name,
          );
          if (!enquiryResponse.ok || !sourcePhoto) {
            throw new Error(
              enquiryResult.error ??
                "That saved image could not be opened for scaling.",
            );
          }
          const imageResponse = await fetch(sourcePhoto.readUrl);
          if (!imageResponse.ok) {
            throw new Error("That saved image could not be downloaded for scaling.");
          }
          const file = new File(
            [await imageResponse.blob()],
            sourcePhoto.originalName,
            { type: sourcePhoto.contentType },
          );
          const loaded = await addPhotoFiles([file]);
          if (loaded[0]) {
            selectPhoto(loaded[0].id);
          }
          setEnquiryId(enquiryId);
        } else {
          await openProject(project.id, name);
        }
        if (!document.querySelector("#photo-measurement-editor")) {
          return;
        }
        document
          .querySelector("#photo-measurement-editor")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      },
      getMeasurementEvidence: () =>
        photos.map((photo) => {
          const referenceMm = Number(photo.calibrationMm);
          return {
            originalName: photo.file?.name ?? photo.name,
            hasReference: Boolean(photo.calibration),
            referenceMm:
              Number.isFinite(referenceMm) && referenceMm > 0
                ? referenceMm
                : null,
            measurementCount: photo.measurements.length,
            annotations: photo.calibration
              ? {
                  width: photo.width,
                  height: photo.height,
                  calibration: photo.calibration,
                  measurements: photo.measurements,
                }
              : undefined,
          };
        }),
    }),
  );

  async function openProject(id: string, photoName?: string) {
    setCloudMessage("");
    try {
      const response = await fetch(
        `/api/dimension-projects?id=${encodeURIComponent(id)}`,
      );
      const result = (await response.json()) as {
        project?: SavedProject & { data: StoredProjectData };
        error?: string;
      };
      if (!response.ok || !result.project) {
        throw new Error(result.error ?? "The project could not be opened.");
      }

      photoUrls.current.forEach((url) => URL.revokeObjectURL(url));
      photoUrls.current.clear();
      const loadedPhotos: LocalPhoto[] = result.project.data.photos.map(
        (photo) => {
          if (!photo.readUrl) {
            throw new Error("A saved project photo link is missing.");
          }
          return {
            ...photo,
            url: photo.readUrl,
          };
        },
      );
      setPhotos(loadedPhotos);
      setSelectedId(
        loadedPhotos.find((photo) => photo.name === photoName)?.id ??
          loadedPhotos[0]?.id ??
          null,
      );
      setProjectId(result.project.id);
      setEnquiryId(result.project.enquiryId);
      setProjectName(result.project.name);
      setDrawingMode("calibrate");
      cancelLine();
      setCloudMessage("Saved project opened.");
    } catch (openError) {
      setCloudMessage(
        openError instanceof Error
          ? openError.message
          : "The project could not be opened.",
      );
    }
  }

  async function deleteProject(id: string) {
    if (!window.confirm("Delete this saved project and its private photos?")) {
      return;
    }
    const response = await fetch(
      `/api/dimension-projects?id=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    const result = (await response.json()) as {
      deleted?: boolean;
      error?: string;
    };
    if (!response.ok || !result.deleted) {
      setCloudMessage(result.error ?? "The project could not be deleted.");
      return;
    }
    if (projectId === id) {
      setProjectId(null);
    }
    setCloudMessage("Saved project deleted.");
    await loadProjects();
  }

  function projectDataForExport() {
    return {
      version: 1,
      name: projectName,
      projectId,
      photos: photos.map((photo) => ({
        id: photo.id,
        name: photo.name,
        blobName: photo.blobName,
        width: photo.width,
        height: photo.height,
        calibration: photo.calibration,
        calibrationMm: photo.calibrationMm,
        measurements: photo.measurements,
      })),
    };
  }

  function downloadBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportEditableProject() {
    downloadBlob(
      new Blob([JSON.stringify(projectDataForExport(), null, 2)], {
        type: "application/json",
      }),
      `${projectName.replace(/[^\w-]+/g, "-") || "BuildSimple-dimensions"}.buildsimple.json`,
    );
  }

  async function annotatedPhotoBlob(photo: LocalPhoto) {
    const imageResponse = await fetch(photo.url);
    if (!imageResponse.ok) {
      throw new Error(`${photo.name} could not be loaded for export.`);
    }
    const bitmap = await createImageBitmap(await imageResponse.blob());
    const canvas = document.createElement("canvas");
    canvas.width = photo.width;
    canvas.height = photo.height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("The annotated image could not be created.");
    }
    context.drawImage(bitmap, 0, 0, photo.width, photo.height);
    bitmap.close();
    const referencePixels = photo.calibration
      ? lineLength(photo.calibration)
      : 0;
    const scale =
      Number(photo.calibrationMm) > 0 && referencePixels > 0
        ? Number(photo.calibrationMm) / referencePixels
        : null;
    const lines = [
      ...(photo.calibration
        ? [{ ...photo.calibration, calibration: true }]
        : []),
      ...photo.measurements.map((line) => ({
        ...line,
        calibration: false,
      })),
    ];
    const width = Math.max(photo.width / 280, 4);
    context.lineCap = "round";
    context.font = `700 ${width * 4}px Arial`;
    context.textAlign = "center";
    for (const line of lines) {
      context.strokeStyle = line.calibration ? "#facc15" : "#38bdf8";
      context.fillStyle = context.strokeStyle;
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(line.start.x, line.start.y);
      context.lineTo(line.end.x, line.end.y);
      context.stroke();
      const label = line.calibration
        ? `${formatMillimetres(Number(photo.calibrationMm))} reference`
        : scale
          ? `≈ ${formatMillimetres(lineLength(line) * scale)}`
          : "";
      if (label) {
        context.strokeStyle = "#0f172a";
        context.lineWidth = width;
        context.strokeText(
          label,
          (line.start.x + line.end.x) / 2,
          (line.start.y + line.end.y) / 2 - width * 3,
        );
        context.fillStyle = "#ffffff";
        context.fillText(
          label,
          (line.start.x + line.end.x) / 2,
          (line.start.y + line.end.y) / 2 - width * 3,
        );
      }
    }
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("The annotated image could not be created.")),
        "image/png",
      ),
    );
  }

  async function exportAnnotatedImage() {
    if (!selectedPhoto) {
      return;
    }
    try {
      downloadBlob(
        await annotatedPhotoBlob(selectedPhoto),
        `${selectedPhoto.name.replace(/\.[^.]+$/, "")}-dimensions.png`,
      );
    } catch (exportError) {
      setCloudMessage(
        exportError instanceof Error
          ? exportError.message
          : "The annotated image could not be created.",
      );
    }
  }

  async function exportPdf() {
    if (photos.length === 0) {
      return;
    }
    try {
      const { PDFDocument } = await import("pdf-lib");
      const document = await PDFDocument.create();
      for (const photo of photos) {
        const image = await document.embedPng(
          await (await annotatedPhotoBlob(photo)).arrayBuffer(),
        );
        const page = document.addPage([595, 842]);
        const availableWidth = 523;
        const availableHeight = 770;
        const scale = Math.min(
          availableWidth / image.width,
          availableHeight / image.height,
        );
        page.drawImage(image, {
          x: (595 - image.width * scale) / 2,
          y: (842 - image.height * scale) / 2,
          width: image.width * scale,
          height: image.height * scale,
        });
      }
      const pdfBytes = Uint8Array.from(await document.save());
      downloadBlob(
        new Blob([pdfBytes.buffer], { type: "application/pdf" }),
        `${projectName.replace(/[^\w-]+/g, "-") || "BuildSimple-dimensions"}.pdf`,
      );
    } catch (exportError) {
      setCloudMessage(
        exportError instanceof Error
          ? exportError.message
          : "The PDF could not be created.",
      );
    }
  }

  const renderedLines = selectedPhoto
    ? [
        ...(selectedPhoto.calibration
          ? [{ ...selectedPhoto.calibration, calibration: true }]
          : []),
        ...selectedPhoto.measurements.map((line) => ({
          ...line,
          calibration: false,
        })),
        ...(draftLine ? [{ ...draftLine, calibration: mode === "calibrate" }] : []),
      ]
    : [];
  const strokeWidth = selectedPhoto
    ? Math.max(selectedPhoto.width / 280, 3)
    : 3;

  return (
    <div id="photo-measurement-editor" className="scroll-mt-6 space-y-6">
      {!embedded ? (
      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
              Saved dimension projects
            </p>
            <h2 className="mt-2 text-xl font-semibold text-slate-950">
              Continue editing later
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Sign in securely with a one-time email code to save photos and
              editable dimensions. Cloud saving happens only when you select
              Save project.
            </p>
          </div>
          {session ? (
            <div className="text-sm lg:text-right">
              <p className="font-semibold text-slate-900">{session.email}</p>
              <p className="text-slate-500">
                {session.role === "platformAdministrator"
                  ? "Platform administrator"
                  : session.role === "builder"
                    ? "Builder administrator"
                    : "Client account"}
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-2 font-semibold text-blue-700 hover:text-blue-800"
              >
                Sign out
              </button>
            </div>
          ) : null}
        </div>

        {!session ? (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => void beginSignIn()}
              className="min-h-11 rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800"
            >
              Sign in securely
            </button>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Microsoft Entra will verify your email with a one-time code.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
            <div className="rounded-2xl bg-blue-50 p-4">
              <label className="block text-sm font-medium text-slate-800">
                Attach photos to project
                <select
                  value={enquiryId}
                  onChange={(event) => {
                    setEnquiryId(event.target.value);
                    setProjectId(null);
                  }}
                  required
                  className="mt-2 min-h-11 w-full rounded-xl border border-blue-200 bg-white px-3 text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Choose a saved project</option>
                  {enquiries.map((enquiry) => (
                    <option key={enquiry.id} value={enquiry.id}>
                      {enquiry.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-800">
                <span className="mt-3 block">Dimension set name</span>
                <input
                  type="text"
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                  maxLength={120}
                  className="mt-2 min-h-11 w-full rounded-xl border border-blue-200 bg-white px-3 text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
              <button
                type="button"
                onClick={() => void saveProject()}
                disabled={isSaving || photos.length === 0 || !enquiryId}
                className="mt-3 min-h-11 w-full rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {isSaving
                  ? "Saving private project..."
                  : projectId
                    ? "Save project changes"
                    : "Save project"}
              </button>
              <p className="mt-2 text-xs leading-5 text-blue-900">
                Saving uploads the source photos and editable measurements to
                private Azure Storage so they can be reopened later.
              </p>
              {enquiries.length === 0 ? (
                <p className="mt-2 text-xs font-semibold text-amber-800">
                  Confirm and save a project enquiry first, then return here
                  using the same email address.
                </p>
              ) : null}
            </div>

            <div>
              <h3 className="font-semibold text-slate-950">
                Saved projects
              </h3>
              {projects.length > 0 ? (
                <ul className="mt-3 max-h-52 space-y-2 overflow-y-auto">
                  {projects.map((project) => (
                    <li
                      key={project.id}
                      className="rounded-xl border border-slate-200 p-3 text-sm"
                    >
                      <p className="font-semibold text-slate-900">
                        {project.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {enquiries.find(
                          (enquiry) => enquiry.id === project.enquiryId,
                        )?.name ?? "Linked BuildSimple project"}
                      </p>
                      {session.role !== "client" ? (
                        <p className="mt-1 text-xs text-slate-500">
                          {project.ownerEmail}
                        </p>
                      ) : null}
                      <div className="mt-2 flex gap-4">
                        <button
                          type="button"
                          onClick={() => void openProject(project.id)}
                          className="font-semibold text-blue-700"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteProject(project.id)}
                          className="font-semibold text-red-700"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  No saved projects yet.
                </p>
              )}
              {enquiries.length > 0 ? (
                <div className="mt-5 border-t border-slate-200 pt-4">
                  <h3 className="font-semibold text-slate-950">
                    Project reports
                  </h3>
                  <ul className="mt-2 space-y-2 text-sm">
                    {enquiries.map((enquiry) => (
                      <li key={enquiry.id}>
                        <a
                          href={enquiry.reportUrl}
                          download
                          className="font-semibold text-blue-700 hover:text-blue-800"
                        >
                          Download {enquiry.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {authMessage ? (
          <p className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
            {authMessage}
          </p>
        ) : null}
        {cloudMessage ? (
          <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">
            {cloudMessage}
          </p>
        ) : null}
      </section>
      ) : null}

      {!initialPhotoName ? (
      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-950">
              {embedded ? "Choose an image to scale" : "Your photo gallery"}
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              {embedded
                ? "Select one of your project images, then draw a reference line over an item with a known real-world size."
                : "Photos remain in your browser until you confirm and save the project."}
            </p>
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800">
            Add photos
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={addPhotos}
              className="sr-only"
            />
          </label>
        </div>

        {photos.length > 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {photos.map((photo) => (
              <div
                key={photo.id}
                className={`overflow-hidden rounded-2xl border-2 bg-slate-50 ${
                  photo.id === selectedId
                    ? "border-blue-600"
                    : "border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectPhoto(photo.id)}
                  className="block w-full text-left"
                  aria-pressed={photo.id === selectedId}
                >
                  <Image
                    src={photo.url}
                    alt=""
                    width={240}
                    height={180}
                    unoptimized
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <span className="block truncate px-3 py-2 text-xs font-medium text-slate-700">
                    {photo.name}
                  </span>
                  <span className="block border-t border-slate-200 px-3 py-2 text-xs font-semibold text-blue-700">
                    Scale this image
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removePhoto(photo.id)}
                  className="w-full border-t border-slate-200 px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50 px-5 py-10 text-center text-sm text-blue-900">
            Add one or more photos to begin.
          </div>
        )}
      </section>
      ) : null}

      {selectedPhoto ? (
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-950 shadow-xl">
            <div className="border-b border-white/10 bg-slate-900 px-4 py-3 text-sm text-white">
              <span className="font-semibold">{selectedPhoto.name}</span>
              <span className="ml-2 text-slate-400">
                Draw directly on the image
              </span>
            </div>
            <div className="relative select-none touch-none">
              <Image
                src={selectedPhoto.url}
                alt={`Dimensioning ${selectedPhoto.name}`}
                width={selectedPhoto.width}
                height={selectedPhoto.height}
                unoptimized
                priority
                className="block h-auto w-full"
                draggable={false}
              />
              <svg
                viewBox={`0 0 ${selectedPhoto.width} ${selectedPhoto.height}`}
                className="absolute inset-0 size-full cursor-crosshair"
                onPointerDown={startLine}
                onPointerMove={moveLine}
                onPointerUp={finishLine}
                onPointerCancel={cancelLine}
                aria-label="Photo dimension drawing surface"
              >
                <rect
                  width={selectedPhoto.width}
                  height={selectedPhoto.height}
                  fill="transparent"
                  pointerEvents="all"
                />
                {renderedLines.map((line) => {
                  const measuredValue =
                    !line.calibration && millimetresPerPixel
                      ? lineLength(line) * millimetresPerPixel
                      : null;
                  const label = line.calibration
                    ? calibrationValue > 0
                      ? `${formatMillimetres(calibrationValue)} reference`
                      : "Reference"
                    : measuredValue
                      ? `≈ ${formatMillimetres(measuredValue)}`
                      : "";
                  const middleX = (line.start.x + line.end.x) / 2;
                  const middleY = (line.start.y + line.end.y) / 2;
                  return (
                    <g key={line.id}>
                      <line
                        x1={line.start.x}
                        y1={line.start.y}
                        x2={line.end.x}
                        y2={line.end.y}
                        stroke={line.calibration ? "#facc15" : "#38bdf8"}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                      />
                      {[line.start, line.end].map((point, index) => (
                        <circle
                          key={index}
                          cx={point.x}
                          cy={point.y}
                          r={strokeWidth * 1.8}
                          fill={line.calibration ? "#facc15" : "#38bdf8"}
                          stroke="#0f172a"
                          strokeWidth={strokeWidth / 2}
                        />
                      ))}
                      {label ? (
                        <text
                          x={middleX}
                          y={middleY - strokeWidth * 3}
                          textAnchor="middle"
                          fill="white"
                          stroke="#0f172a"
                          strokeWidth={strokeWidth}
                          paintOrder="stroke"
                          fontSize={strokeWidth * 4}
                          fontWeight="700"
                        >
                          {label}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <aside className="space-y-5 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                Step 1
              </p>
              <h3 className="mt-1 font-semibold text-slate-950">
                Set the known reference
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Draw across an item whose real size you know, then enter that
                size in millimetres.
              </p>
              <button
                type="button"
                onClick={() => setDrawingMode("calibrate")}
                className={`mt-3 min-h-10 w-full rounded-full px-4 text-sm font-semibold transition ${
                  mode === "calibrate"
                    ? "bg-yellow-400 text-slate-950"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Draw reference line
              </button>
              <label className="mt-3 block text-sm font-medium text-slate-800">
                Known size in mm
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="decimal"
                  value={selectedPhoto.calibrationMm}
                  onChange={(event) => {
                    const value = event.target.value;
                    setPhotos((current) =>
                      current.map((photo) =>
                        photo.id === selectedPhoto.id
                          ? { ...photo, calibrationMm: value }
                          : photo,
                      ),
                    );
                  }}
                  placeholder="For example, 900"
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>

            <div className="border-t border-slate-200 pt-5">
              <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                Step 2
              </p>
              <h3 className="mt-1 font-semibold text-slate-950">
                Measure another item
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Draw between any two points on the same flat surface.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!millimetresPerPixel) {
                    setError(
                      "Draw the reference line and enter its known size first.",
                    );
                    return;
                  }
                  setDrawingMode("measure");
                  setError("");
                }}
                className={`mt-3 min-h-10 w-full rounded-full px-4 text-sm font-semibold transition ${
                  mode === "measure"
                    ? "bg-sky-500 text-white"
                    : "bg-blue-700 text-white hover:bg-blue-800"
                }`}
              >
                Draw measurement line
              </button>
            </div>

            {selectedPhoto.measurements.length > 0 && millimetresPerPixel ? (
              <div className="border-t border-slate-200 pt-5">
                <h3 className="font-semibold text-slate-950">Measurements</h3>
                <ol className="mt-3 space-y-2">
                  {selectedPhoto.measurements.map((measurement, index) => (
                    <li
                      key={measurement.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span>
                        {index + 1}. ≈{" "}
                        {formatMillimetres(
                          lineLength(measurement) * millimetresPerPixel,
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeMeasurement(measurement.id)}
                        className="font-semibold text-red-700"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}

            {photos.length > 0 ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-xl font-semibold text-slate-950">
                  Download reference files
                </h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Create portable project data, an annotated copy of the selected
                  image, or a PDF containing every dimensioned photo.
                </p>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <button
                    type="button"
                    onClick={exportEditableProject}
                    className="min-h-11 rounded-full border border-blue-200 px-5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Download editable project
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportAnnotatedImage()}
                    disabled={!selectedPhoto}
                    className="min-h-11 rounded-full border border-blue-200 px-5 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    Download annotated image
                  </button>
                  <button
                    type="button"
                    onClick={() => void exportPdf()}
                    className="min-h-11 rounded-full bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    Download PDF
                  </button>
                </div>
              </section>
            ) : null}

            <button
              type="button"
              onClick={clearDimensions}
              className="min-h-10 w-full rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Clear dimensions
            </button>
          </aside>
        </section>
      ) : null}

      {error ? (
        <p
          className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        <strong>Approximate measurements only.</strong> Perspective changes
        scale across a photograph. For the best result, keep the reference and
        measured lines on the same flat surface. Confirm critical dimensions
        with a tape, laser measure, or qualified professional.
      </div>
    </div>
  );
});

export default PhotoDimensioner;
