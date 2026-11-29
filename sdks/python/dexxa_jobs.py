import json, urllib.request, urllib.error

class DexxaJobsClient:
    def __init__(self, base_url="http://127.0.0.1:4000", access_token=None):
        self.base_url = base_url.rstrip("/")
        self.access_token = access_token

    @classmethod
    def from_api_key(cls, base_url, api_key):
        req = urllib.request.Request(base_url.rstrip("/") + "/api/v1/auth/api-key/token",
            data=json.dumps({"apiKey": api_key}).encode(), headers={"content-type": "application/json"})
        with urllib.request.urlopen(req) as res:
            return cls(base_url, json.loads(res.read())["tokens"]["accessToken"])

    def request(self, method, path, body=None):
        headers = {"content-type": "application/json"}
        if self.access_token:
            headers["authorization"] = "Bearer " + self.access_token
        req = urllib.request.Request(self.base_url + "/api/v1" + path, method=method,
            data=json.dumps(body).encode() if body else None, headers=headers)
        try:
            with urllib.request.urlopen(req) as res:
                return json.loads(res.read())
        except urllib.error.HTTPError as error:
            raise RuntimeError(json.loads(error.read()).get("detail", "request failed")) from error
