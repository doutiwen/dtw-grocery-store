import ReportTextEngine from './reportTextEngine.js';

const reportConfig = {
  fieldTransforms: [
    { outputKey: 'plate', expr: (f) => f.meta.plate },
    { outputKey: 'startText', expr: (f) => ReportTextEngine.formatTime(f.meta.startTime) },
    { outputKey: 'endText', expr: (f) => ReportTextEngine.formatTime(f.meta.endTime) },
    { outputKey: 'totalKm', expr: (f) => ReportTextEngine.fixed1(f.stat.totalDistanceKm) },
    { outputKey: 'totalDriveMin', expr: (f) => ReportTextEngine.fixed1(f.stat.totalDriveMin) },
    { outputKey: 'totalStopMin', expr: (f) => ReportTextEngine.fixed1(f.stat.totalStopMin) },
    // 最高车速：原先只在原始数据中存在，未进入任何文段
    { outputKey: 'maxSpeed', expr: (f) => ReportTextEngine.fixed1(f.stat.maxSpeed) },
    { outputKey: 'stopCount', expr: (f) => f.stopList.length },
    {
      outputKey: 'maxStopItem',
      expr: (f) => {
        if (!f.stopList || f.stopList.length === 0) {
          return { durationMin: 0, startTime: null, endTime: null };
        }
        return f.stopList.reduce((a, b) => (a.durationMin > b.durationMin ? a : b), f.stopList[0]);
      },
    },
    { outputKey: 'hasFatigue', expr: (f) => f.fatigueList.length > 0 },
    // 各类预警/异常记录数量：后端可能不返回这些清单，统一做空值兜底
    { outputKey: 'overSpeedCount', expr: (f) => (f.overSpeedList || []).length },
    { outputKey: 'fatigueCount', expr: (f) => (f.fatigueList || []).length },
    { outputKey: 'nightDriveCount', expr: (f) => (f.nightDriveList || []).length },
    { outputKey: 'gapAbnormalCount', expr: (f) => (f.gapAbnormalList || []).length },
  ],
  chapters: [
    {
      chapterKey: 'overview',
      type: 'branch',
      branchConfig: {
        branches: [
          {
            // 存在疲劳预警记录时，概述不能再说“未达到触发时间”
            condition: (f) => f.hasFatigue,
            template:
              '车辆{{plate}}在报告时段内，最长停车{{maxStopItem.durationMin.toFixed(0)}}分钟；报告期内存在疲劳驾驶预警记录，需重点关注驾驶连续性。',
          },
          {
            condition: () => true,
            template:
              '车辆{{plate}}在报告时段内，最长停车{{maxStopItem.durationMin.toFixed(0)}}分钟，之后继续正常行驶，未达到疲劳驾驶预警触发时间，所以此车辆没有疲劳驾驶预警及报警。',
          },
        ],
      },
    },
    {
      chapterKey: 'mainDrivePeriod',
      type: 'branch',
      branchConfig: {
        branches: [
          {
            condition: (f) => f.driveList.length > 0,
            template:
              '车辆从{{startText}}开始记录，即进入持续行驶状态。直至报告结束时间{{endText}}，车辆保持运动。',
          },
          { condition: () => true, template: '报告期内无有效行驶记录。' },
        ],
      },
    },
    {
      // 新增：里程/时长/最高车速汇总，使用原先未被引用的 stat 汇总字段
      chapterKey: 'mileageSummary',
      type: 'branch',
      branchConfig: {
        branches: [
          {
            condition: (f) => f.stat.totalDistanceKm > 0 || f.stat.totalDriveMin > 0,
            template:
              '报告时段内累计行驶约{{totalKm}}公里，累计行驶时长约{{totalDriveMin}}分钟，累计停车时长约{{totalStopMin}}分钟，最高车速{{maxSpeed}}km/h。',
          },
          {
            condition: () => true,
            template: '报告时段内未记录到有效的里程与行驶时长数据。',
          },
        ],
      },
    },
    {
      chapterKey: 'stopItemList',
      type: 'list',
      listConfig: {
        sourceExpr: (f) => f.stopList,
        itemSnippet: `停车时段：
开始时间：{{formatTime(startTime)}}
结束时间：{{formatTime(endTime)}}
停车时长：约 {{durationMin.toFixed(1)}}分钟。
说明：{{getStopDescByMin(durationMin)}}`,
        itemSeparator: '\n——————\n',
        emptyText: '本次未识别到疑似停车/停滞时段。',
      },
    },
    {
      chapterKey: 'stopSummaryFragment',
      type: 'fragment',
      fragmentConfig: {
        separator: '\n',
        fragments: [
          {
            condition: (f) => f.stopList.length > 0,
            snippet: '报告期识别到{{stopCount}}段可能的停车或者长时间停滞。',
          },
          {
            condition: (f) => f.maxStopItem.durationMin >= 60,
            snippet:
              '其中最主要停车时段：{{formatTime(maxStopItem.startTime)}} - {{formatTime(maxStopItem.endTime)}}，约{{maxStopItem.durationMin.toFixed(0)}}分钟，车辆很可能在服务区或目的地进行了长时间的休息。',
          },
        ],
      },
    },
    {
      // 新增：安全与异常情况，使用原先未被引用的超速/疲劳/夜间/数据异常清单
      chapterKey: 'safetySummary',
      type: 'fragment',
      fragmentConfig: {
        separator: '\n',
        fragments: [
          {
            condition: (f) => f.hasFatigue,
            snippet: '报告期内触发疲劳驾驶预警{{fatigueCount}}次，建议关注驾驶连续性。',
          },
          {
            condition: (f) => f.overSpeedCount > 0,
            snippet: '报告期内发生超速{{overSpeedCount}}次，最高车速达到{{maxSpeed}}km/h。',
          },
          {
            condition: (f) => f.nightDriveCount > 0,
            snippet: '报告期内存在夜间行驶记录{{nightDriveCount}}条。',
          },
          {
            condition: (f) => f.gapAbnormalCount > 0,
            snippet:
              '报告期内存在数据中断或异常{{gapAbnormalCount}}段，相关时段的里程与停车判断可能存在偏差。',
          },
          {
            // 四类记录均为空时，给出明确的“无异常”结论
            condition: (f) =>
              !f.hasFatigue &&
              f.overSpeedCount === 0 &&
              f.nightDriveCount === 0 &&
              f.gapAbnormalCount === 0,
            snippet: '报告期内未发现超速、疲劳驾驶、夜间行驶及数据中断异常记录。',
          },
        ],
      },
    },
    {
      chapterKey: 'finalRemark',
      type: 'fragment',
      fragmentConfig: {
        separator: '\n',
        fragments: [
          {
            condition: () => true,
            snippet:
              '需要注意的是，由于数据记录存在秒级的延时，且停车判断主要依据数据点的时间间隔，上述分析是基于现有数据的最合理推断。',
          },
        ],
      },
    },
  ],
};

const vehicleMileageQueryReportText = new ReportTextEngine(reportConfig);

export default vehicleMileageQueryReportText;
