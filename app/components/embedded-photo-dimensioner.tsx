"use client";

import { forwardRef, memo, type Ref } from "react";
import PhotoDimensioner, {
  type PhotoDimensionerHandle,
} from "./photo-dimensioner";

type Evidence = {
  originalName: string;
  hasReference: boolean;
  referenceMm: number | null;
  measurementCount: number;
};

type EmbeddedPhotoDimensionerProps = {
  file: File;
  photoName: string;
  onEvidenceChange: (photoName: string, evidence: Evidence[]) => void;
};

const EmbeddedPhotoDimensioner = memo(
  forwardRef<PhotoDimensionerHandle, EmbeddedPhotoDimensionerProps>(
    function EmbeddedPhotoDimensioner(
      { file, photoName, onEvidenceChange },
      ref: Ref<PhotoDimensionerHandle>,
    ) {
      return (
        <PhotoDimensioner
          ref={ref}
          embedded
          initialFile={file}
          initialPhotoName={photoName}
          onMeasurementEvidenceChange={(evidence) =>
            onEvidenceChange(photoName, evidence)
          }
        />
      );
    },
  ),
);

export default EmbeddedPhotoDimensioner;
