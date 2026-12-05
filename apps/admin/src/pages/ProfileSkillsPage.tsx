import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type ProfileBundleResponse } from '../lib/apiClient.js';
import {
  Badge,
  Button,
  Card,
  SafeMarkdownPreview,
  StatePanel,
} from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ProfileSkillsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [previewAbout, setPreviewAbout] = useState(false);

  const bundleQuery = useQuery({
    queryKey: ['admin', 'profile'],
    queryFn: () => adminApi.getProfileBundle(),
  });

  const [profileDraft, setProfileDraft] = useState<ProfileBundleResponse['profile'] | null>(null);
  const [skillName, setSkillName] = useState('');
  const [skillGroupId, setSkillGroupId] = useState('');
  const [skillCategory, setSkillCategory] = useState<
    'languages' | 'frontend' | 'backend' | 'databases' | 'tools'
  >('frontend');
  const [skillIcon, setSkillIcon] = useState('fa-solid fa-code');

  const profileForm = profileDraft ?? bundleQuery.data?.profile ?? null;
  const setProfileForm = setProfileDraft;
  const activeGroupId = skillGroupId || bundleQuery.data?.skillGroups[0]?.id || '';

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'profile'] });

  const saveProfileMutation = useMutation({
    mutationFn: (form: ProfileBundleResponse['profile']) =>
      adminApi.updateProfile({
        fullName: form.fullName,
        handle: form.handle,
        primaryRole: form.primaryRole,
        secondaryPositioning: form.secondaryPositioning,
        location: form.location,
        email: form.email,
        tagline: form.tagline,
        alternativeTagline: form.alternativeTagline,
        heroSummary: form.heroSummary,
        aboutMarkdown: form.aboutMarkdown,
        version: form.version,
      }),
    onSuccess: async () => {
      setProfileDraft(null);
      await invalidate();
      pushToast({ tone: 'success', title: 'Profile updated & revalidation enqueued' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Profile save failed', detail: err.message }),
  });

  const createSkillMutation = useMutation({
    mutationFn: () =>
      adminApi.createSkill({
        groupId: activeGroupId,
        name: skillName,
        categoryKey: skillCategory,
        iconClass: skillIcon,
        sortOrder: 99,
        published: true,
      }),
    onSuccess: async () => {
      setSkillName('');
      await invalidate();
      pushToast({ tone: 'success', title: 'Skill added' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Skill create failed', detail: err.message }),
  });

  const deleteSkillMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteSkill(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'info', title: 'Skill removed' });
    },
  });

  if (bundleQuery.isLoading || !profileForm) {
    return <StatePanel kind="loading" title="Loading profile, education, and skills..." />;
  }

  if (bundleQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load profile bundle"
        message={bundleQuery.error.message}
      />
    );
  }

  const { education, skillGroups } = bundleQuery.data!;

  return (
    <div className="space-y-6">
      <Card
        title="Canonical Profile & Copy"
        description="Requires preview check before saving public copy updates."
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => setPreviewAbout((p) => !p)}>
              {previewAbout ? 'Edit Copy' : 'Preview Before Saving'}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={saveProfileMutation.isPending}
              onClick={() => saveProfileMutation.mutate(profileForm)}
            >
              {saveProfileMutation.isPending ? 'Saving...' : 'Save Profile'}
            </Button>
          </>
        }
      >
        {previewAbout ? (
          <div className="space-y-3">
            <h3 className="text-base font-semibold">
              {profileForm.fullName} ({profileForm.handle}) — {profileForm.primaryRole}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">{profileForm.tagline}</p>
            <SafeMarkdownPreview markdown={profileForm.aboutMarkdown} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Primary Role</label>
              <input
                className="admin-input"
                value={profileForm.primaryRole}
                onChange={(e) => setProfileForm({ ...profileForm, primaryRole: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Location</label>
              <input
                className="admin-input"
                value={profileForm.location}
                onChange={(e) => setProfileForm({ ...profileForm, location: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Tagline</label>
              <input
                className="admin-input"
                value={profileForm.tagline}
                onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">About Markdown</label>
              <textarea
                rows={4}
                className="admin-input font-mono text-xs"
                value={profileForm.aboutMarkdown}
                onChange={(e) => setProfileForm({ ...profileForm, aboutMarkdown: e.target.value })}
              />
            </div>
          </div>
        )}
      </Card>

      <Card title="Verified Education" description="Canonical MKU degree record.">
        <ul className="space-y-3">
          {education.map((edu) => (
            <li
              key={edu.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {edu.degree} · CGPA {edu.cgpa}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {edu.institution}, {edu.university} ({edu.startYear}–{edu.endYear})
                </p>
              </div>
              <Badge tone={edu.published ? 'success' : 'neutral'}>
                {edu.published ? 'Published' : 'Hidden'}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Technical Skills (Capability Groups)"
        description="Displayed without fake percentage sliders or arbitrary proficiency ratings."
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createSkillMutation.mutate();
          }}
          className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-5"
        >
          <input
            required
            placeholder="Skill name (e.g. Docker)"
            className="admin-input sm:col-span-1"
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
          />
          <select
            className="admin-input"
            value={activeGroupId}
            onChange={(e) => setSkillGroupId(e.target.value)}
            aria-label="Skill group"
          >
            {skillGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            className="admin-input"
            value={skillCategory}
            onChange={(e) => setSkillCategory(e.target.value as typeof skillCategory)}
            aria-label="Filter category"
          >
            <option value="languages">languages</option>
            <option value="frontend">frontend</option>
            <option value="backend">backend</option>
            <option value="databases">databases</option>
            <option value="tools">tools</option>
          </select>
          <input
            className="admin-input font-mono text-xs"
            value={skillIcon}
            onChange={(e) => setSkillIcon(e.target.value)}
            aria-label="Icon class"
          />
          <Button type="submit" variant="primary" disabled={createSkillMutation.isPending}>
            Add Skill
          </Button>
        </form>

        <div className="space-y-4">
          {skillGroups.map((group) => (
            <div key={group.id} className="rounded-lg border border-[var(--border-subtle)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{group.name}</h3>
                {group.isSecondaryEdge ? <Badge tone="info">Security Edge</Badge> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {group.skills.map((skill) => (
                  <span
                    key={skill.id}
                    className="admin-muted inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs"
                  >
                    <span>{skill.name}</span>
                    <button
                      type="button"
                      onClick={() => deleteSkillMutation.mutate(skill.id)}
                      className="text-[var(--text-muted)] hover:text-rose-500"
                      aria-label={`Remove ${skill.name}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
