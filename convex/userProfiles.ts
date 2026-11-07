import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { findMembershipByEmail, requireAuth } from "./authz";

function displayName(onboardingName: string, firstName: string) {
  const [, ...familyNames] = onboardingName.trim().split(/\s+/);
  return [firstName.trim(), ...familyNames].filter(Boolean).join(" ");
}

function completionFor(profile: {
  firstName?: string;
  title?: string;
  department?: string;
  bio?: string;
  avatarId?: unknown;
}) {
  const fields = [profile.firstName, profile.title, profile.department, profile.bio, profile.avatarId];
  return Math.round((fields.filter((value) => Boolean(value && String(value).trim())).length / fields.length) * 100);
}

export const current = query({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");
    const user = await ctx.db.get(userId);
    if (!user?.email) throw new Error("Your account has no email address.");
    const membership = await findMembershipByEmail(ctx.db, user.email);
    const existing = await ctx.db.query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const onboardingName = existing?.nameAtOnboarding || membership?.name?.trim() || user.name?.trim() || user.email;
    const firstName = existing?.firstName || onboardingName.split(/\s+/)[0] || user.email;
    const profile = {
      email: user.email,
      ...(membership?.role ? { role: membership.role } : {}),
      onboardingName,
      firstName,
      displayName: displayName(onboardingName, firstName),
      title: existing?.title || "",
      department: existing?.department || "",
      bio: existing?.bio || "",
      phone: existing?.phone || "",
      location: existing?.location || "",
      ...(existing?.avatarId ? { avatarId: existing.avatarId } : {}),
      avatarUrl: existing?.avatarId ? await ctx.storage.getUrl(existing.avatarId) : null,
    };
    return { ...profile, completion: completionFor(profile) };
  },
});

export const generateAvatarUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAuth(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const save = mutation({
  args: {
    firstName: v.string(),
    title: v.string(),
    department: v.string(),
    bio: v.string(),
    phone: v.string(),
    location: v.string(),
    avatarId: v.optional(v.id("_storage")),
    clearAvatar: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAuth(ctx);
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");
    const user = await ctx.db.get(userId);
    if (!user?.email) throw new Error("Your account has no email address.");
    const email = user.email.trim().toLowerCase();
    const membership = await findMembershipByEmail(ctx.db, email);
    const onboardingName = membership?.name?.trim() || user.name?.trim() || email;
    const firstName = args.firstName.trim();
    if (!firstName) throw new Error("Enter your first name.");
    const existing = await ctx.db.query("userProfiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const nameAtOnboarding = existing?.nameAtOnboarding || onboardingName;
    const avatarFields = args.clearAvatar
      ? { avatarId: undefined }
      : args.avatarId || existing?.avatarId
        ? { avatarId: args.avatarId || existing?.avatarId }
        : {};
    const saved = {
      userId,
      email,
      nameAtOnboarding,
      firstName,
      title: args.title.trim(),
      department: args.department.trim(),
      bio: args.bio.trim(),
      phone: args.phone.trim(),
      location: args.location.trim(),
      ...avatarFields,
      updatedAt: Date.now(),
    };
    if (existing) await ctx.db.patch(existing._id, saved);
    else await ctx.db.insert("userProfiles", saved);

    if (membership) {
      const [, ...familyNames] = nameAtOnboarding.split(/\s+/);
      await ctx.db.patch(membership._id, {
        name: [firstName, ...familyNames].filter(Boolean).join(" "),
      });
    }

    return { displayName: displayName(nameAtOnboarding, firstName) };
  },
});
