// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import type { UsageEngine } from '@shared/protocol'
import { trace } from '../lib/trace'
import { EngineSeg, EngineFootnote, useEngineFilter } from './EngineSeg'
import { InsightsHead } from './InsightsHead'
import { LoadingSkeleton, EarlyPanel } from './InsightsStates'
import { PlanSection } from './PlanSection'
import { LiveQuotaStrip } from './LiveQuotaStrip'
import { WinDivider } from './WinDivider'
import { WinStrip } from './WinStrip'
import { TrendCard } from './TrendCard'
import { ConcentrateCard } from './ConcentrateCard'
import { GuardrailsCard } from './GuardrailsCard'
import { TopSessionsCard, ByProjectCard } from './WhereCards'
import { RhythmCard } from './RhythmCard'
import { useT } from '../../i18n'

const nav = trace('nav')

export function InsightsView(): React.JSX.Element {
  const t = useT()
  const stats = useStore((s) => s.usageStats)
  const loading = useStore((s) => s.usageStatsLoading)
  const filters = useStore((s) => s.usageFilters)
  const load = useStore((s) => s.loadUsageStats)
  const openUsage = useStore((s) => s.openUsage)
  const { current: engine, shown: mixed } = useEngineFilter()

  const window = filters.window ?? '7d'
  const marks = mixed && engine === 'all'
  const pickEngine = (e: UsageEngine): void => {
    nav('insights-engine', { engine: e })
    void load({ engine: e })
  }
  const openProject = (projectId: string): void => {
    nav('open-usage', { projectId })
    openUsage(projectId)
  }
  const early =
    !!stats && stats.sessionCount === 0 && Object.keys(stats.rhythm.promptsByDay).length === 0

  return (
    <div className="ins-view">
      <div className="ins-col">
        <InsightsHead
          seg={mixed && <EngineSeg current={engine} onPick={pickEngine} />}
          loading={loading}
          onRefresh={() => void load()}
        />

        <PlanSection engine={engine} mixed={mixed} planCard={stats?.caps.planCard !== false} onPick={pickEngine} />
        <LiveQuotaStrip />

        {!stats ? (
          loading ? (
            <LoadingSkeleton />
          ) : (
            <p className="ins-empty">{t('schedules.insights.noData')}</p>
          )
        ) : early ? (
          <EarlyPanel />
        ) : (
          <>
            <WinDivider window={window} onPick={(w) => void load({ window: w })} />
            <WinStrip stats={stats} />
            <EngineFootnote engines={stats.engines} />
            <TrendCard byDay={stats.byDay} byHour={stats.byHour} window={window} split={stats.caps.cacheReads} />
            <ConcentrateCard byModel={stats.byModel} byType={stats.byType} warm={stats.caps.cacheReads} marks={marks} />
            <GuardrailsCard guardrails={stats.guardrails} engine={engine} marks={marks} />
            <RhythmCard rhythm={stats.rhythm} />
            <div className="cards2">
              <TopSessionsCard stats={stats} marks={marks} onOpen={openProject} />
              <ByProjectCard stats={stats} onOpen={openProject} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
