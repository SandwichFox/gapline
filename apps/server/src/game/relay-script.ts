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
# UDP Format 2025. Leave this window open while you play.
#
# Keep this file to yourself: the key in it lets anyone send game data to your Gapline.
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

$address = [System.Net.IPAddress]::Loopback
if ($Lan) { $address = [System.Net.IPAddress]::Any }
try {
  $udp = [System.Net.Sockets.UdpClient]::new([System.Net.IPEndPoint]::new($address, $Port))
} catch {
  Stop-Relay "UDP port $Port is in use. Is another telemetry app, or Gapline itself, running on this PC?"
}
$udp.Client.ReceiveBufferSize = 1048576
$relayed = [System.Collections.Generic.HashSet[int]]::new()
foreach ($id in $PacketIds) { [void]$relayed.Add($id) }
$none = [System.Threading.CancellationToken]::None
$binary = [System.Net.WebSockets.WebSocketMessageType]::Binary
$text = [System.Net.WebSockets.WebSocketMessageType]::Text
$open = [System.Net.WebSockets.WebSocketState]::Open
$readable = [System.Net.Sockets.SelectMode]::SelectRead

Write-Host "Gapline relay: UDP $($address):$Port -> $Server"
$wait = 2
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
    $sent = 0
    $since = [DateTime]::UtcNow
    $from = [System.Net.IPEndPoint]::new([System.Net.IPAddress]::Any, 0)
    while ($ws.State -eq $open) {
      if ($udp.Client.Poll(500000, $readable)) {
        $packet = $udp.Receive([ref]$from)
        if ($packet.Length -ge 29 -and $relayed.Contains([int]$packet[6])) {
          $ws.SendAsync([System.ArraySegment[byte]]::new($packet), $binary, $true, $none).Wait()
          $sent++
        }
      }
      $now = [DateTime]::UtcNow
      if (($now - $since).TotalSeconds -ge 5) {
        Write-Host ('{0:HH:mm:ss}  {1} packets/s to Gapline' -f (Get-Date), [int]($sent / ($now - $since).TotalSeconds))
        $sent = 0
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
