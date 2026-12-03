# Email extractor

A small FastAPI service that reads booking confirmations from a user's Gmail. It returns structured flight, hotel and event bookings. Only the Voyago backend calls it, and the backend sends the user's stored Gmail OAuth token with each request. The service keeps no credentials and needs no `.env`.

## Endpoints

| Endpoint | Body | Does |
| --- | --- | --- |
| `POST /scan` | `{ "credentials_dict": {...} }` | Reads the last 30 days of mail from known airline, hotel and ticket senders. |
| `POST /search` | `{ "credentials_dict": {...}, "query": "..." }` | Runs a Gmail search query instead. |

Both return a list of bookings. The response models are in `formats/schemas.py`.

## How it works

- `services/gmail_service.py` fetches the messages and their text. The default sender list is here.
- `filters/email_filter.py` drops untrusted senders, promotions and mail without booking keywords.
- `extractors/booking_extractor.py` pulls out dates, prices, airports, hotel names and booking references. It uses regular expressions plus spaCy (`en_core_web_sm`, installed from `requirements.txt`).

## Run

```sh
python -m venv venv
venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --port 8000
```

uvicorn listens only on `127.0.0.1` by default. Keep it that way: the service trusts whatever token it is sent. The Docker image listens on all interfaces inside its container, but `docker-compose.yml` publishes no port for it, so only the app container can reach it.

`python test_filter.py` runs the extractor on two sample emails and prints the fields it found.
