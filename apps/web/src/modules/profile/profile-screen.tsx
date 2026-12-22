"use client";
import { useState } from "react";
import { ImagePicker } from "@/components/image-picker";
import { Avatar, Button } from "@/components/ui";
import { uploadImage } from "@/lib/images/upload";
import * as profileApi from "./api-client";
import type { MyProfile } from "./schema";

/** The signed-in user's photo and name (seen by colleagues on screens and reports). */
export function ProfileScreen({ initial }: { initial: MyProfile }) {
  const [profile, setProfile] = useState(initial);
  const [name, setName] = useState(initial.displayName ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      setProfile(await profileApi.updateProfile({ displayName: name }));
      setMessage("บันทึกแล้ว");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-lg space-y-6 rounded-xl bg-white p-6 ring-1 ring-stone-200">
      <ImagePicker
        label="รูปของฉัน"
        shape="circle"
        imageUrl={profile.avatarUrl}
        placeholder={<Avatar src={null} name={profile.displayName ?? profile.email} size="lg" />}
        onPick={async (file) => {
          const path = await uploadImage(file, "avatar", { userId: profile.userId });
          setProfile(await profileApi.setAvatar(path));
        }}
        onRemove={async () => setProfile(await profileApi.removeAvatar())}
      />
      <p className="text-xs text-stone-500">เพื่อนร่วมงานในร้านเห็นรูปนี้ รูปถูกย่อเหลือ 512px ก่อนอัปโหลด และไม่มีข้อมูลตำแหน่งจากกล้องติดไปด้วย</p>
      <form onSubmit={saveName} className="space-y-2">
        <label className="block text-sm text-stone-600">
          ชื่อที่แสดง
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-stone-300 px-3" />
        </label>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={saving || !name.trim() || name.trim() === profile.displayName}>บันทึกชื่อ</Button>
          {message && <span role="status" className="text-sm text-stone-600">{message}</span>}
        </div>
      </form>
      <p className="text-sm text-stone-500">{profile.email}</p>
    </div>
  );
}
