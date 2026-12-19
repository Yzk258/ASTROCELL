import { useState } from 'react'
import type { AuthResponse, VisibleWorldResponse } from './apis/client'
import { GamePage } from './pages/GamePage'
import { LobbyPage } from './pages/LobbyPage'

export default function App() {
  const [auth, setAuth] = useState<AuthResponse | null>(null)
  const [world, setWorld] = useState<VisibleWorldResponse | null>(null)
  const [lastSaveId,setLastSaveId] = useState<string>()

  if (auth && world) {
    return (
      <GamePage key={world.saveId} onEnterBranch={setWorld}
        userToken={auth.userToken}
        initialWorld={world}
        onBackToLobby={() => {setLastSaveId(world.saveId);setWorld(null)}}
      />
    )
  }

  return (
    <LobbyPage
      lastSaveId={lastSaveId}
      auth={auth}
      onAuth={setAuth}
      onLogout={() => {
        setLastSaveId(undefined)
        setAuth(null)
        setWorld(null)
      }}
      onEnterWorld={setWorld}
    />
  )
}
