import React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Asks before submitting a storyboard whose narration will lengthen some shots. */
export default function NarrationExtensionDialog({ review, onConfirm, onCancel }) {
  const extensions = review?.extensions || [];
  const added = extensions.reduce((total, item) => total + item.to - item.from, 0);
  return (
    <AlertDialog open={Boolean(review)} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>延長旁白較長的分鏡？</AlertDialogTitle>
          <AlertDialogDescription>
            這些分鏡的旁白預估會超過目前秒數。送出後會依實際語音長度延長，影片總長約
            <span className="tabular-nums"> {review?.totalSeconds} → {(review?.totalSeconds || 0) + added} </span>
            秒。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
          {extensions.map((item) => (
            <li key={item.shotId} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2">
              <span className="min-w-0 truncate">
                第 {item.index + 1} 幕{item.title ? `・${item.title}` : ""}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {item.from} 秒 → <span className="font-medium text-foreground">約 {item.to} 秒</span>
              </span>
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>返回修改</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>延長並送出</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
