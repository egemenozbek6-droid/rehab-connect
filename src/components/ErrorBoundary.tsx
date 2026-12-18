import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode; resetKey?: string }
type State = { error: Error | null }

/** Bir ekranda beklenmedik hata olursa tüm uygulama beyaz kalmasın; alt menü çalışmaya devam eder. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ekran hatası:', error, info.componentStack)
  }

  componentDidUpdate(prev: Props) {
    // Başka bir sekmeye geçilince hata ekranı kendiliğinden kalkar
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="content">
        <div className="card" role="alert">
          <div className="card-title">⚠️ Bu ekran açılamadı</div>
          <div className="card-sub" style={{ marginTop: 6 }}>Bir şeyler ters gitti. Tekrar deneyebilir, sayfayı yenileyebilir ya da alttaki menüden başka bir sayfaya geçebilirsiniz. Sorun sürerse "Hata bildir" ile bize yazın.</div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>Tekrar dene</button>
            <button className="btn btn-outline" onClick={() => window.location.reload()}>Sayfayı yenile</button>
          </div>
        </div>
      </div>
    )
  }
}
