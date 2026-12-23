#!/bin/bash
# Local funnel-shape smoke test for bibibowl-korean-grill server.js
cd "$(dirname "$0")"
export PORT=8094 BREVO_API_KEY=
rm -f /tmp/bibibowl_local.log
node server.js > /tmp/bibibowl_local.log 2>&1 &
SRV=$!
sleep 0.9
echo "== healthz"; curl -s localhost:8094/healthz; echo
echo "== / title"; curl -s localhost:8094/ | grep -o '<title>[^<]*' | head -1
for pg in menu bibimbap-bowls korean-corndogs visit contact privacy thanks; do
  echo "== /$pg"; curl -s -o /dev/null -w '%{http_code} ' localhost:8094/$pg; curl -s localhost:8094/$pg | grep -o '<title>[^<]*' | head -1
done
echo "== utm GET root"; curl -s -o /dev/null -w '%{http_code}\n' 'localhost:8094/?utm_content=smoke-utm'
echo "== utm GET /menu (must 200, not 404)"; curl -s -o /dev/null -w '%{http_code}\n' 'localhost:8094/menu?utm_content=smoke-utm'
echo "== /open"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type} size=%{size_download}\n' 'localhost:8094/open?t=local-smoke'
echo "== index.html 301"; curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' localhost:8094/index.html
echo "== style.css"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type}\n' localhost:8094/style.css
echo "== og.png"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type} size=%{size_download}\n' localhost:8094/og.png
echo "== favicon"; curl -s -o /dev/null -w 'code=%{http_code} type=%{content_type}\n' localhost:8094/favicon.svg
echo "== x-robots header"; curl -s -I localhost:8094/ | grep -i x-robots
echo "== 404 body code"; curl -s -o /dev/null -w '%{http_code}\n' localhost:8094/nope
echo "== POST contact (no key -> 502, CONTACT logged first)"; curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8094/contact --data-urlencode 'name=Smoke Test' --data-urlencode 'email=smoke@example.com' --data-urlencode 'message=Local shape probe.' --data-urlencode 'purpose=Question'
echo "== POST contact missing email -> 400"; curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8094/contact --data-urlencode 'name=OnlyName'
echo "== funnel log lines"
grep -E '^(OPEN|CLICK|CONTACT|MAILERR|bibibowl) ' /tmp/bibibowl_local.log
sleep 0.2
kill $SRV 2>/dev/null
wait $SRV 2>/dev/null
echo "SMOKE-DONE"
