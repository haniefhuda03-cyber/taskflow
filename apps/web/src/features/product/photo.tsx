"use client";
import { Choice } from "@/features/product/choice";
import { useState } from "react";
import { Modal, useProduct, useAction, problem } from "./common";

export function encode(file: File) {
  if (
    file.size > 5 * 1024 * 1024 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw Error("Choose a JPEG, PNG or WebP up to 5 MB.");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Cannot read image."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}
// Leave room for metadata in the 1 MiB JSON request after base64 encoding.
export async function encodeScreenshot(file: File) {
  const original = await encode(file);
  const budget = 900_000;
  if (original.length <= budget) return original;
  const image = new Image();
  image.src = original;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > 25_000_000)
    throw Error("Choose a screenshot up to 25 megapixels.");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Cannot resize this screenshot.");
  for (const size of [1600, 1280, 960, 640]) {
    const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL("image/webp", 0.86);
    if (result.startsWith("data:image/") && result.length <= budget) return result;
  }
  throw Error("Choose a smaller screenshot.");
}

export function Photo({ url, src }: { url: string; src?: string | null }) {
  const [image, setImage] = useState("");
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const { run, pending } = useAction();
  const { notify, confirm } = useProduct();
  async function upload() {
    try {
      const img = new Image();
      img.src = image;
      await img.decode();
      const size = Math.min(img.width, img.height) / zoom;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 400;
      canvas
        .getContext("2d")!
        .drawImage(
          img,
          ((img.width - size) * x) / 100,
          ((img.height - size) * y) / 100,
          size,
          size,
          0,
          0,
          400,
          400,
        );
      await run(
        url + "/photo",
        "POST",
        { image: canvas.toDataURL("image/webp", 0.9) },
        "Photo saved.",
        () => setImage(""),
      );
    } catch (e) {
      notify(problem(e), "error");
    }
  }
  return (
    <div className="tf-inline">
      <span
        className="tf-avatar large"
        style={{
          backgroundImage:
            src && /^(data:image|\/api\/v1)/.test(src)
              ? "url(" + JSON.stringify(src) + ")"
              : undefined,
        }}
      />
      <label className="upload">
        <span>Change photo</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            try {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) setImage(await encode(file));
            } catch (err) {
              notify(problem(err), "error");
            }
          }}
        />
      </label>
      {src && (
        <button
          type="button"
          className="red"
          onClick={async () => {
            if (
              await confirm(
                "Remove photo?",
                "The current image will be deleted.",
                "Remove",
              )
            )
              await run(
                url + "/photo",
                "POST",
                { image: null },
                "Photo removed.",
              );
          }}
        >
          Remove
        </button>
      )}
      {image && (
        <Modal title="Crop photo" close={() => setImage("")}>
          <div className="tf-crop">
            <div
              style={{
                backgroundImage: "url(" + JSON.stringify(image) + ")",
                backgroundPosition: x + "% " + y + "%",
                width: zoom * 100 + "%",
                height: zoom * 100 + "%",
                left: (1 - zoom) * x + "%",
                top: (1 - zoom) * y + "%",
              }}
            />
          </div>
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="3"
              step=".1"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
          </label>
          <label>
            Horizontal
            <input
              type="range"
              value={x}
              onChange={(e) => setX(+e.target.value)}
            />
          </label>
          <label>
            Vertical
            <input
              type="range"
              value={y}
              onChange={(e) => setY(+e.target.value)}
            />
          </label>
          <button className="primary" disabled={pending} onClick={upload}>
            Save photo
          </button>
        </Modal>
      )}
    </div>
  );
}
export function Zone({ value }: { value: string }) {
  return (
    <label>
      Time zone
      <Choice name="timeZone" defaultValue={value}>
        {[
          ...new Set([value, "UTC", ...Intl.supportedValuesOf("timeZone")]),
        ].map((t) => (
          <option value={t} key={t}>
            {t.replaceAll("_", " ")}
          </option>
        ))}
      </Choice>
    </label>
  );
}
