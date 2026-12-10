// 极简 history 路由：只实现本应用实际用到的能力（静态/单参数路由、
// RouterLink、RouterView、app.use(router)），替代 vue-router 以压缩首屏脚本。
// 路由组件保持动态 import，因此各页面依旧按需加载。
import {
  defineAsyncComponent,
  defineComponent,
  h,
  inject,
  reactive,
  type App,
  type Component,
} from 'vue'

export type RouteRecord = {
  path: string
  name?: string
  component: () => Promise<{ default: Component }>
  props?: boolean
}

type CompiledRoute = {
  regex: RegExp
  paramNames: string[]
  record: RouteRecord
}

type RouterState = {
  currentPath: string
  routes: CompiledRoute[]
}

const ROUTER_KEY = Symbol('mini-router')

function compile(path: string): { regex: RegExp; paramNames: string[] } {
  const paramNames: string[] = []
  const pattern = path
    .replace(/[.*+?^${}()|[\]\\]/g, (match) => (match === ':' ? match : `\\${match}`))
    .replace(/:([^/]+)/g, (_match, name) => {
      paramNames.push(name)
      return '([^/]+)'
    })
  return { regex: new RegExp(`^${pattern}$`), paramNames }
}

export function createWebHistory() {
  return { mode: 'history' as const }
}

export function createRouter(options: { history: unknown; routes: RouteRecord[] }) {
  const state = reactive<RouterState>({
    currentPath: typeof window !== 'undefined' ? window.location.pathname : '/',
    routes: options.routes.map((record) => {
      const { regex, paramNames } = compile(record.path)
      return { regex, paramNames, record }
    }),
  })

  function navigate(path: string) {
    if (path === state.currentPath) return
    window.history.pushState({}, '', path)
    state.currentPath = path
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => {
      state.currentPath = window.location.pathname
    })
  }

  function resolve(path: string) {
    for (const route of state.routes) {
      const match = route.regex.exec(path)
      if (!match) continue
      const params: Record<string, string> = {}
      route.paramNames.forEach((name, index) => {
        params[name] = decodeURIComponent(match[index + 1])
      })
      return { route, params }
    }
    return null
  }

  const RouterLink = defineComponent({
    name: 'RouterLink',
    props: { to: { type: String, required: true } },
    setup(props, { slots }) {
      return () => {
        const current = state.currentPath
        const exact = current === props.to
        const active = exact || (props.to !== '/' && current.startsWith(props.to))
        const classes = [
          'nav-item',
          active ? 'router-link-active' : '',
          exact ? 'router-link-exact-active' : '',
        ].filter(Boolean)
        return h(
          'a',
          {
            href: props.to,
            class: classes,
            'aria-current': exact ? 'page' : undefined,
            onClick: (event: MouseEvent) => {
              event.preventDefault()
              navigate(props.to)
            },
          },
          slots.default?.(),
        )
      }
    },
  })

  const RouterView = defineComponent({
    name: 'RouterView',
    setup() {
      const router = inject(ROUTER_KEY) as ReturnType<typeof createRouter>
      return () => {
        const matched = router.resolve(router.state.currentPath)
        if (!matched) return null
        const { record } = matched.route
        const asyncComp = defineAsyncComponent(record.component)
        const props = record.props ? matched.params : {}
        return h(asyncComp, { key: router.state.currentPath, ...props })
      }
    },
  })

  const router = {
    state,
    resolve,
    push: navigate,
    install(app: App) {
      app.provide(ROUTER_KEY, router)
      app.component('RouterLink', RouterLink)
      app.component('RouterView', RouterView)
    },
  }
  return router
}

export type MiniRouter = ReturnType<typeof createRouter>

/** 组合式访问路由状态，等价于本应用此前对 $route 的用法。 */
export function useRouter(): MiniRouter {
  const router = inject(ROUTER_KEY) as MiniRouter | undefined
  if (!router) throw new Error('路由尚未安装，请先 app.use(router)')
  return router
}
