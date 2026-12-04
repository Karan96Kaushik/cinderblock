import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Download, Loader2, Trash2, Upload } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { useSettings } from '@/hooks/use-settings'
import { Haptic } from '@/lib/haptics'
import { friendlySyncMessage } from '@/lib/sync-status'
import { downloadTrainingLogsBackup } from '@/lib/training-backup'
import {
  deleteCloudBackup,
  fetchCloudBackup,
  listCloudBackups,
  uploadCloudBackup,
  type CloudBackupSummary,
} from '@/lib/supabase/backups'
import { restoreTrainingBackupLocally } from '@/lib/supabase/restore'
import {
  importTrainingLogFromDevice,
  listAccountTrainingLogDevices,
  type RemoteDeviceTrainingLog,
} from '@/lib/supabase/training-log-sync'
import { getDeviceId } from '@/lib/device-id'
import { readGymLog } from '@/lib/sync/storage'
import { readRunLog } from '@/lib/running'
import { ConfirmRow } from '@/components/settings/confirm-row'

function shortDeviceId(id: string): string {
  if (id.length <= 14) return id
  return `${id.slice(0, 10)}…${id.slice(-4)}`
}

export function BackupScreen() {
  const { user, authBackend, isAuthenticated, isSupabaseEnabled } = useAuth()
  const { replaceSettings } = useSettings()
  const cloudEnabled = isSupabaseEnabled && isAuthenticated && authBackend === 'supabase'
  const userId = user?.id ?? null
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cloudBackups, setCloudBackups] = useState<CloudBackupSummary[]>([])
  const [cloudLoading, setCloudLoading] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null)
  const [devices, setDevices] = useState<RemoteDeviceTrainingLog[]>([])
  const [devicesLoading, setDevicesLoading] = useState(false)
  const [confirmImportDeviceId, setConfirmImportDeviceId] = useState<string | null>(null)
  const currentDeviceId = useMemo(() => getDeviceId(), [])
  const otherDevices = useMemo(() => devices.filter((d) => !d.isCurrent), [devices])
  const gymDays = Object.keys(readGymLog()).length
  const runs = readRunLog().length

  const fail = (err: unknown, fallback: string) => {
    setError(friendlySyncMessage(err, fallback))
    setMessage(null)
    Haptic.error()
  }

  const refreshCloud = useCallback(async () => {
    if (!cloudEnabled || !userId) {
      setCloudBackups([])
      setDevices([])
      return
    }
    setCloudLoading(true)
    setDevicesLoading(true)
    try {
      const [backups, deviceLogs] = await Promise.all([
        listCloudBackups(userId),
        listAccountTrainingLogDevices(userId),
      ])
      setCloudBackups(backups)
      setDevices(deviceLogs)
      setError(null)
    } catch (err) {
      fail(err, "Couldn't load cloud backups.")
    } finally {
      setCloudLoading(false)
      setDevicesLoading(false)
    }
  }, [cloudEnabled, userId])

  useEffect(() => {
    void refreshCloud()
  }, [refreshCloud])

  const handleDownload = () => {
    const { gymDays: days, runs: runCount, metrics } = downloadTrainingLogsBackup()
    setError(null)
    setMessage(`Downloaded ${days} workout days, ${runCount} runs, ${metrics} metrics.`)
    Haptic.success()
  }

  const handleUpload = async () => {
    if (!userId) return
    setCloudBusy(true)
    setMessage(null)
    setError(null)
    try {
      const saved = await uploadCloudBackup(userId)
      setCloudBackups((prev) => [saved, ...prev])
      setMessage(`Uploaded backup (${saved.gymDays} days · ${saved.runs} runs).`)
      Haptic.success()
    } catch (err) {
      fail(err, "Couldn't upload the backup.")
    } finally {
      setCloudBusy(false)
    }
  }

  const handleRestore = async (backupId: string) => {
    if (!userId) return
    setCloudBusy(true)
    setMessage(null)
    setError(null)
    try {
      const payload = await fetchCloudBackup(userId, backupId)
      const result = restoreTrainingBackupLocally(payload, userId)
      replaceSettings(result.settings)
      setConfirmRestoreId(null)
      setMessage(`Restored ${result.gymDays} days · ${result.runs} runs · ${result.metrics} metrics.`)
      Haptic.success()
    } catch (err) {
      fail(err, "Couldn't restore that backup.")
    } finally {
      setCloudBusy(false)
    }
  }

  const handleDeleteCloud = async (backupId: string) => {
    if (!userId) return
    setCloudBusy(true)
    try {
      await deleteCloudBackup(userId, backupId)
      setCloudBackups((prev) => prev.filter((b) => b.id !== backupId))
      if (confirmRestoreId === backupId) setConfirmRestoreId(null)
      Haptic.warning()
    } catch (err) {
      fail(err, "Couldn't delete that backup.")
    } finally {
      setCloudBusy(false)
    }
  }

  const handleImportDevice = async (sourceDeviceId: string) => {
    if (!userId) return
    setCloudBusy(true)
    setMessage(null)
    setError(null)
    try {
      const result = await importTrainingLogFromDevice(userId, sourceDeviceId)
      setConfirmImportDeviceId(null)
      await refreshCloud()
      setMessage(
        `Merged from ${shortDeviceId(sourceDeviceId)} (${result.gymDays} days · ${result.runs} runs · ${result.metrics} metrics).`,
      )
      Haptic.success()
    } catch (err) {
      fail(err, "Couldn't merge from that device.")
    } finally {
      setCloudBusy(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-28 space-y-4">
      <button
        type="button"
        onClick={handleDownload}
        data-haptic="selection"
        className="w-full min-h-11 rounded-xl border border-neon-orange/40 bg-neon-orange/10 font-mono text-xs font-bold tracking-widest uppercase text-neon-orange hover:bg-neon-orange/20 transition-colors flex items-center justify-center gap-2"
      >
        <Download className="w-4 h-4" />
        Download backup
      </button>
      <p className="font-mono text-[10px] text-muted-foreground">
        {gymDays === 0 && runs === 0
          ? 'No logs yet — the file will still download.'
          : `${gymDays} workout ${gymDays === 1 ? 'day' : 'days'} · ${runs} ${runs === 1 ? 'run' : 'runs'}`}
      </p>

      {cloudEnabled && (
        <div className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-neon-orange">
            Cloud · {shortDeviceId(currentDeviceId)}
          </p>
          <button
            type="button"
            onClick={() => void handleUpload()}
            disabled={cloudBusy}
            data-haptic="selection"
            className="w-full min-h-11 rounded-xl border border-border font-mono text-xs font-bold tracking-widest uppercase text-foreground hover:border-neon-orange/40 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {cloudBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Upload current data
          </button>

          {cloudLoading ? (
            <p className="font-mono text-xs text-muted-foreground flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin" /> Loading backups…
            </p>
          ) : cloudBackups.length === 0 ? (
            <p className="font-mono text-xs text-muted-foreground">No cloud backups yet.</p>
          ) : (
            <div className="space-y-2">
              {cloudBackups.map((backup) => (
                <div key={backup.id} className="rounded-xl border border-border bg-card/30 p-3 space-y-2">
                  <div>
                    <p className="font-mono text-xs text-foreground">{backup.label ?? 'Backup'}</p>
                    <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      {format(new Date(backup.createdAt), 'MMM d yyyy · h:mm a')} · {backup.gymDays} days ·{' '}
                      {backup.runs} runs
                    </p>
                  </div>
                  {confirmRestoreId === backup.id ? (
                    <ConfirmRow
                      label="Restore this backup over data on this device?"
                      onConfirm={() => void handleRestore(backup.id)}
                      onCancel={() => setConfirmRestoreId(null)}
                    />
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => setConfirmRestoreId(backup.id)}
                        data-haptic="warning"
                        className="flex-1 min-h-11 rounded-md border border-neon-orange/40 font-mono text-[10px] uppercase tracking-wider text-neon-orange"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => void handleDeleteCloud(backup.id)}
                        data-haptic="warning"
                        aria-label="Delete backup"
                        className="min-h-11 min-w-11 rounded-md border border-neon-red/30 font-mono text-[10px] uppercase tracking-wider text-neon-red flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 space-y-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-neon-yellow">
              Merge from another device
            </p>
            <p className="font-mono text-[10px] text-muted-foreground">Newer entries win if both devices logged the same day.</p>
            {devicesLoading ? (
              <p className="font-mono text-xs text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin" /> Loading devices…
              </p>
            ) : otherDevices.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground">No other devices on this account yet.</p>
            ) : (
              <div className="space-y-2">
                {otherDevices.map((device) => (
                  <div key={device.deviceId} className="rounded-xl border border-border bg-card/30 p-3 space-y-2">
                    <div>
                      <p className="font-mono text-xs text-foreground" title={device.deviceId}>
                        {shortDeviceId(device.deviceId)}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground mt-0.5">
                        Updated {format(new Date(device.updatedAt), 'MMM d yyyy · h:mm a')} · {device.gymDays} days ·{' '}
                        {device.runs} runs · {device.metrics} metrics
                      </p>
                    </div>
                    {confirmImportDeviceId === device.deviceId ? (
                      <ConfirmRow
                        label="Merge this device’s logs into this device?"
                        onConfirm={() => void handleImportDevice(device.deviceId)}
                        onCancel={() => setConfirmImportDeviceId(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => setConfirmImportDeviceId(device.deviceId)}
                        data-haptic="selection"
                        className="w-full min-h-11 rounded-md border border-neon-yellow/40 font-mono text-[10px] uppercase tracking-wider text-neon-yellow hover:bg-neon-yellow/10 transition-colors disabled:opacity-50"
                      >
                        Import and merge
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!cloudEnabled && (
        <p className="font-mono text-[10px] text-muted-foreground">
          Sign in to upload, restore, and merge from another device.
        </p>
      )}
      {error && <p className="font-mono text-xs text-neon-red">{error}</p>}
      {message && <p className="font-mono text-xs text-neon-yellow">{message}</p>}
    </div>
  )
}
