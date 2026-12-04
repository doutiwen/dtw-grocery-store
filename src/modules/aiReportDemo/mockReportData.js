/**
 * 车辆里程查询报告的演示数据
 * 时间线（2026-05-01 21:07:20 ~ 2026-05-02 05:33:36，共约 506 分钟）：
 * - 夜间跨零点行驶，含一次约 280 分钟的长时间停车
 * - 已包含超速、疲劳驾驶、夜间行驶、数据中断四类异常，便于观察 AI 与模板输出的差异
 */
const mockReportData = {
  meta: {
    plate: '皖KT2790',
    startTime: 1777640840000, // 2026-05-01 21:07:20
    endTime: 1777671216000, // 2026-05-02 05:33:36
  },
  // 汇总口径与下方明细保持一致：行驶 210.0 + 停车 296.3 ≈ 总时长 506.3 分钟
  stat: {
    totalDistanceKm: 286.2,
    totalDriveMin: 210.0,
    totalStopMin: 296.3,
    maxSpeed: 98.5,
  },
  // 停车明细：合计 296.3 分钟，其中 22:29:41~03:09:47 为长时间停车
  stopList: [
    {
      startTime: 1777641357000, // 21:15:57
      endTime: 1777641705000, // 21:21:45
      durationSec: 348,
      durationMin: 5.8,
      locationName: '',
    },
    {
      startTime: 1777643054000, // 21:44:14
      endTime: 1777643625000, // 21:53:45
      durationSec: 571,
      durationMin: 9.5,
      locationName: '',
    },
    {
      startTime: 1777645781000, // 22:29:41
      endTime: 1777662587000, // 次日 03:09:47
      durationSec: 16806,
      durationMin: 280.1,
      locationName: '',
    },
    {
      startTime: 1777663251000, // 03:20:51（26 秒，疑似信号抖动）
      endTime: 1777663277000,
      durationSec: 26,
      durationMin: 0.43,
      locationName: '',
    },
    {
      startTime: 1777665411000, // 03:56:51（26 秒，疑似信号抖动）
      endTime: 1777665437000,
      durationSec: 26,
      durationMin: 0.43,
      locationName: '',
    },
  ],
  // 行驶明细：按停车时段切分，合计约 210.0 分钟
  driveList: [
    { startTime: 1777640840000, endTime: 1777641357000 }, // 21:07:20 ~ 21:15:57
    { startTime: 1777641705000, endTime: 1777643054000 }, // 21:21:45 ~ 21:44:14
    { startTime: 1777643625000, endTime: 1777645781000 }, // 21:53:45 ~ 22:29:41
    { startTime: 1777662587000, endTime: 1777663251000 }, // 03:09:47 ~ 03:20:51
    { startTime: 1777663277000, endTime: 1777665411000 }, // 03:21:17 ~ 03:56:51
    { startTime: 1777665437000, endTime: 1777671216000 }, // 03:57:17 ~ 05:33:36
  ],
  // 超速记录：限速 80km/h，峰值均未超过 stat.maxSpeed
  overSpeedList: [
    {
      startTime: 1777644200000, // 22:03:20
      endTime: 1777644320000, // 22:05:20
      durationSec: 120,
      maxSpeed: 97.2,
      limitSpeed: 80,
    },
    {
      startTime: 1777669000000, // 次日 04:36:40
      endTime: 1777669120000, // 04:38:40
      durationSec: 120,
      maxSpeed: 94.8,
      limitSpeed: 80,
    },
  ],
  // 疲劳驾驶：长时间停车后于凌晨继续长时间行驶，触发夜间疲劳预警
  fatigueList: [
    {
      startTime: 1777668600000, // 次日 04:30:00
      endTime: 1777668900000, // 04:35:00
      durationSec: 300,
      level: '中度',
      desc: '夜间时段连续驾驶触发疲劳驾驶预警',
    },
  ],
  // 夜间行驶：22:00~22:29 与 03:09~05:00 两段
  nightDriveList: [
    { startTime: 1777644000000, endTime: 1777645781000 }, // 22:00:00 ~ 22:29:41
    { startTime: 1777662587000, endTime: 1777671000000 }, // 次日 03:09:47 ~ 05:00:00
  ],
  // 数据中断：一段发生在长时间停车期间，一段发生在凌晨行驶途中
  gapAbnormalList: [
    {
      startTime: 1777655000000, // 次日 01:03:20（长时间停车期间）
      endTime: 1777655900000, // 01:18:20
      gapSec: 900,
      desc: '数据中断约 15 分钟',
    },
    {
      startTime: 1777667960000, // 次日 04:19:20（行驶途中）
      endTime: 1777668200000, // 04:23:20
      gapSec: 240,
      desc: '数据中断约 4 分钟',
    },
  ],
};

export default mockReportData;
