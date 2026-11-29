package dexxa

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
)

type Client struct {
	BaseURL     string
	AccessToken string
	HTTP        *http.Client
}

func (c *Client) Request(method, path string, body any) (map[string]any, error) {
	var payload []byte
	if body != nil {
		var err error
		payload, err = json.Marshal(body)
		if err != nil { return nil, err }
	}
	req, err := http.NewRequest(method, c.BaseURL+"/api/v1"+path, bytes.NewReader(payload))
	if err != nil { return nil, err }
	req.Header.Set("content-type", "application/json")
	if c.AccessToken != "" { req.Header.Set("authorization", "Bearer "+c.AccessToken) }
	client := c.HTTP
	if client == nil { client = http.DefaultClient }
	res, err := client.Do(req)
	if err != nil { return nil, err }
	defer res.Body.Close()
	var out map[string]any
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil { return nil, err }
	if res.StatusCode >= 400 { return nil, errors.New("request failed with status " + res.Status) }
	return out, nil
}
