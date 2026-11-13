// The relay for the game PC as a PowerShell script, made for one server and its key: Windows comes
// with everything it needs. It runs on Windows PowerShell 5.1 (no PowerShell 7 syntax), is plain
// ASCII with CRLF line ends (5.1 reads scripts without a byte order mark as the ANSI code page).
// PowerShell's variable names ignore case: $Name and $name are one variable.

/** The game's packets Gapline reads (packet ids), the only ones the relay sends on. */
export const RELAYED_PACKETS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11];

/** A value in a single-quoted PowerShell string; PowerShell also takes typographic quotes as quotes. */
function quoted(value: string): string {
  return `'${value.replace(/['‘’‚‛]/g, (q) => q + q)}'`;
}

export function relayScript(o: { url: string; key: string }): string {
  const lines = String.raw`# Gapline relay: sends the telemetry of F1 25 on this PC to Gapline over the web connection.
#
# Start it with a right-click on the file: "Run with PowerShell". In the game, set
# Settings > Telemetry Settings: UDP Telemetry On, UDP IP Address 127.0.0.1, UDP Port 20777,
# UDP Broadcast Mode Off, UDP Format 2025. Leave this window open while you play. Windows may ask
# whether PowerShell may use the network: allowing it is only needed with -Lan.
#
# Keep this file to yourself: the key in it lets anyone send game data to your Gapline.
# The window shows every few seconds how many packets come from the game and go to Gapline, and
# what to check in the game when nothing arrives.
# -Lan also takes telemetry from other devices on your network (a console sending to this PC).

param(
  [int]$Port = 20777,
  [switch]$Lan
)

$Server = ${quoted(o.url)}
$Key = ${quoted(o.key)}
# The packets Gapline reads (packet ids); the others are not sent.
$PacketIds = @(${RELAYED_PACKETS.join(', ')})

$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Gapline relay'
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12

function Stop-Relay([string]$Message) {
  Write-Host $Message -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}

function Get-Reason($ErrorRecord) {
  $e = $ErrorRecord.Exception
  while ($e.InnerException) { $e = $e.InnerException }
  return $e.Message
}

# Listens on every address of this PC, so the game's packets arrive whether it sends to 127.0.0.1,
# to this PC's network address or as a broadcast. Without -Lan only packets from this PC count.
try {
  $udp = [System.Net.Sockets.UdpClient]::new([System.Net.IPEndPoint]::new([System.Net.IPAddress]::Any, $Port))
} catch {
  Stop-Relay "UDP port $Port is in use. Close other telemetry apps (SimHub, CrewChief, another relay window, Gapline itself) on this PC and start the relay again."
}
$udp.Client.ReceiveBufferSize = 1048576
$relayed = [System.Collections.Generic.HashSet[int]]::new()
foreach ($id in $PacketIds) { [void]$relayed.Add($id) }
$mine = [System.Collections.Generic.HashSet[string]]::new()
[void]$mine.Add('127.0.0.1')
foreach ($nic in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
  foreach ($ua in $nic.GetIPProperties().UnicastAddresses) { [void]$mine.Add($ua.Address.ToString()) }
}
$none = [System.Threading.CancellationToken]::None
$binary = [System.Net.WebSockets.WebSocketMessageType]::Binary
$text = [System.Net.WebSockets.WebSocketMessageType]::Text
$open = [System.Net.WebSockets.WebSocketState]::Open
$readable = [System.Net.Sockets.SelectMode]::SelectRead

function Show-Hints {
  Write-Host "Nothing from F1 25 on UDP port $Port yet. In the game, check Settings > Telemetry Settings:" -ForegroundColor Yellow
  Write-Host "  UDP Telemetry: On   UDP Broadcast Mode: Off   UDP IP Address: 127.0.0.1   UDP Port: $Port   UDP Format: 2025" -ForegroundColor Yellow
  Write-Host '  The game takes new telemetry settings once you are back in a session (restart the game if not).' -ForegroundColor Yellow
  Write-Host '  Another telemetry app on this PC (SimHub, CrewChief, ...) may take the packets: close it or let it forward to another port.' -ForegroundColor Yellow
  if (-not $Lan) { Write-Host '  A console or another PC sends to this PC? Start the relay with -Lan.' -ForegroundColor Yellow }
}

if ($Lan) {
  Write-Host "Gapline relay: UDP *:$Port (this PC and the network) -> $Server"
} else {
  Write-Host "Gapline relay: UDP 127.0.0.1:$Port (this PC) -> $Server"
}
$wait = 2
$heard = $false
$started = [DateTime]::UtcNow
$hinted = [DateTime]::MinValue
while ($true) {
  $ws = [System.Net.WebSockets.ClientWebSocket]::new()
  try {
    $ws.ConnectAsync([Uri]$Server, $none).Wait()
    $keyBytes = [System.Text.Encoding]::UTF8.GetBytes($Key)
    $ws.SendAsync([System.ArraySegment[byte]]::new($keyBytes), $text, $true, $none).Wait()
    $answer = $ws.ReceiveAsync([System.ArraySegment[byte]]::new([byte[]]::new(16)), $none)
    if (-not $answer.Wait(10000) -or $answer.Result.MessageType -ne $text) {
      Stop-Relay 'Gapline did not take the key. Download the relay script again from the F1 25 setup in Gapline.'
    }
    Write-Host 'Connected. Start a session in F1 25.' -ForegroundColor Green
    $wait = 2
    $got = 0
    $sent = 0
    $format = 0
    $stranger = ''
    $since = [DateTime]::UtcNow
    $from = [System.Net.IPEndPoint]::new([System.Net.IPAddress]::Any, 0)
    while ($ws.State -eq $open) {
      if ($udp.Client.Poll(500000, $readable)) {
        try { $packet = $udp.Receive([ref]$from) } catch { continue }
        if (-not $Lan -and -not $mine.Contains($from.Address.ToString())) {
          $stranger = $from.Address.ToString()
          continue
        }
        $got++
        if ($packet.Length -lt 29) { continue }
        $format = [int]$packet[0] + 256 * [int]$packet[1]
        if ($relayed.Contains([int]$packet[6])) {
          $ws.SendAsync([System.ArraySegment[byte]]::new($packet), $binary, $true, $none).Wait()
          $sent++
        }
      }
      $now = [DateTime]::UtcNow
      $span = ($now - $since).TotalSeconds
      if ($span -ge 5) {
        Write-Host ('{0:HH:mm:ss}  {1} packets/s from F1 25, {2} packets/s to Gapline' -f (Get-Date), [int]($got / $span), [int]($sent / $span))
        if ($got -gt 0) { $heard = $true }
        if ($got -gt 0 -and $format -ne 2025) {
          Write-Host "The game sends UDP Format $format. Set UDP Format to 2025 in the game's telemetry settings." -ForegroundColor Yellow
        }
        if ($stranger) {
          Write-Host "Packets from $stranger on the network are ignored. Start the relay with -Lan to send them on." -ForegroundColor Yellow
        }
        if ($got -eq 0 -and -not $heard -and ($now - $started).TotalSeconds -ge 15 -and ($now - $hinted).TotalSeconds -ge 60) {
          Show-Hints
          $hinted = $now
        }
        $got = 0
        $sent = 0
        $stranger = ''
        $since = $now
      }
    }
    throw 'The connection to Gapline closed.'
  } catch {
    Write-Host "$(Get-Reason $_) Trying again in $wait s." -ForegroundColor Yellow
    Start-Sleep -Seconds $wait
    $wait = [Math]::Min($wait * 2, 30)
  } finally {
    $ws.Dispose()
  }
}
`;
  return `${lines.replace(/\r?\n/g, '\r\n')}`;
}
