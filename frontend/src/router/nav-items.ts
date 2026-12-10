// 工作台导航配置独立成模块：App 外壳不再内联 18 个模块的长清单，
// 同时供路由、菜单复用。
export interface NavItem {
  label: string
  path: string
}

export const NAV_ITEMS: NavItem[] = [
  { label: '运营概览', path: '/' },
  { label: '测区登记', path: '/zone' },
  { label: '控制点记', path: '/control' },
  { label: '水准观测', path: '/leveling' },
  { label: '导线记录', path: '/traverse' },
  { label: '碎部点记', path: '/detail' },
  { label: '外业草图', path: '/sketch' },
  { label: '卫星定位', path: '/gnss' },
  { label: '实地拍照', path: '/photo' },
  { label: '仪器台账', path: '/instrument' },
  { label: '标石记录', path: '/monument' },
  { label: '坐标转换', path: '/transform' },
  { label: '界址记录', path: '/boundary' },
  { label: '内业审查', path: '/review' },
  { label: '测绘报告', path: '/report' },
  { label: '成果归档', path: '/archive' },
  { label: '平差计算', path: '/calc' },
  { label: '元数据录', path: '/metadata' },
  { label: '外业交接', path: '/handover' },
]
