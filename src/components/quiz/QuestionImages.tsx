import { describeError } from "../../lib/errors";
import { useNearViewport } from "../../lib/useNearViewport";
import { useEffect, useState } from "react";
import Modal from "../Modal";
import { ActionButton, LoadingBlock, Notice } from "../admin/ui";
import { listImages, imageUrl, type QuestionImage } from "../../lib/images";
import { useAsync } from "../../lib/useAsync";
import { useAuth } from "../../lib/auth";

function Asset({ asset }: { asset: QuestionImage }) {
  const { user } = useAuth();
  const url = useAsync(() => imageUrl(asset.path), `${asset.path}|${user?.id}`);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
  }, [url.data]);
  if (url.error)
    return (
      <Notice tone="warning">
        تعذّر تحميل الصورة.{" "}
        <ActionButton onClick={url.reload}>إعادة المحاولة</ActionButton>
      </Notice>
    );
  if (url.loading || !url.data) return <LoadingBlock label="جارٍ تحميل الصورة…" />;
  if (expired)
    return <ActionButton onClick={() => { setExpired(false); url.reload(); }}>تحميل الصورة مجدداً</ActionButton>;
  return (
    <figure className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setZoom(1);
          url.reload();
        }}
        className="block w-full overflow-hidden rounded-2xl border border-border bg-bg p-2"
        aria-label={`تكبير الصورة: ${asset.alt}`}
      >
        <img
          src={url.data}
          alt={asset.alt}
          loading="lazy"
          decoding="async"
          onError={() => setExpired(true)}
          className="mx-auto max-h-96 max-w-full object-contain"
        />
      </button>
      <figcaption className="text-xs text-muted">
        {asset.category} · {asset.alt}
      </figcaption>
      {open && url.data && (
        <Modal
          title={asset.alt}
          onClose={() => setOpen(false)}
          wide
          className="image-dialog"
        >
          <div className="mb-4 flex flex-wrap gap-3">
            <ActionButton
              disabled={zoom >= 4}
              onClick={() => setZoom((z) => Math.min(4, z + 0.5))}
            >
              تكبير +
            </ActionButton>
            <ActionButton
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
            >
              تصغير −
            </ActionButton>
            <ActionButton onClick={() => setZoom(1)}>إعادة الضبط</ActionButton>
          </div>
          <div className="max-h-[72dvh] overflow-auto" dir="ltr">
            <img
              src={url.data}
              alt={asset.alt}
              onError={() => setExpired(true)}
              className="mx-auto max-w-none"
              style={{ width: `${zoom * 100}%` }}
            />
          </div>
        </Modal>
      )}
    </figure>
  );
}
export default function QuestionImages({
  questionId,
  kind = "question",
}: {
  questionId: string;
  kind?: "question" | "explanation";
}) {
  const { user, ready } = useAuth();
  const { ref, visible } = useNearViewport();
  const data = useAsync(
    () => (visible ? listImages(questionId, kind) : Promise.resolve([])),
    `${questionId}|${kind}|${ready}|${user?.id}|${visible}`,
  );
  if (data.error)
    return (
      <Notice tone="warning">
        {describeError(data.error)}{" "}
        <ActionButton onClick={data.reload}>إعادة المحاولة</ActionButton>
      </Notice>
    );
  return (
    <div ref={ref} className="min-h-px space-y-4">
      {data.data?.map((asset) => (
        <Asset key={asset.id} asset={asset} />
      ))}
    </div>
  );
}
