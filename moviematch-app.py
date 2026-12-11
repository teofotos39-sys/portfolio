import os
import random

import requests
import streamlit as st
from dotenv import load_dotenv

load_dotenv()

TOKEN = os.getenv("TMDB_TOKEN")
API_URL = "https://api.themoviedb.org/3/discover/movie"
POSTER_BASE = "https://image.tmdb.org/t/p/w500"

MOODS = {
    "😂 Хочу посмеяться": "35",
    "😱 Хочу страшное": "27|53",
    "❤️ Хочу романтику": "10749",
    "🚀 Хочу приключения": "12|28",
    "🤯 Хочу подумать": "18|9648|878",
    "😌 Что-нибудь лёгкое": "35|10751|16",
    # Моё изменение 1: новое настроение.
    # 80 — криминал, 9648 — детектив.
    "🕵️ Хочу детектив": "80|9648",
}

# PRO: названия жанров, чтобы объяснять, почему фильм подходит.
GENRE_NAMES = {
    12: "приключения",
    16: "мультфильм",
    18: "драма",
    27: "ужасы",
    28: "боевик",
    35: "комедия",
    53: "триллер",
    80: "криминал",
    878: "фантастика",
    9648: "детектив",
    10749: "мелодрама",
    10751: "семейный",
}

# PRO: фильтр по длительности (минуты). None — без ограничения.
RUNTIMES = {
    "Любая": (None, None),
    "⏱ До 1,5 часа": (None, 90),
    "🕑 1,5–2 часа": (90, 120),
    "🍿 Больше 2 часов": (120, None),
}

MOVIE_PAGE = "https://www.themoviedb.org/movie/"


# Моё изменение 3: добавлен параметр count — сколько фильмов показать.
def get_movies(mood, company, min_rating, year_from, count=3,
               runtime="Любая"):
    if not TOKEN:
        raise ValueError("Не найден TMDB_TOKEN в файле .env")

    genres = MOODS[mood]

    # Для семейного просмотра делаем отдельное безопасное правило.
    if company == "👨‍👩‍👧 С семьёй":
        genres = "10751|16"

    headers = {
        "Authorization": f"Bearer {TOKEN}",
        "accept": "application/json"
    }

    params = {
        "language": "ru-RU",
        "sort_by": "popularity.desc",
        "include_adult": "false",
        "with_genres": genres,
        "vote_average.gte": min_rating,
        "vote_count.gte": 200,
        "primary_release_date.gte": f"{year_from}-01-01"
    }

    # PRO: добавляем параметры длительности, только если они заданы.
    runtime_from, runtime_to = RUNTIMES[runtime]
    if runtime_from:
        params["with_runtime.gte"] = runtime_from
    if runtime_to:
        params["with_runtime.lte"] = runtime_to

    response = requests.get(
        API_URL,
        headers=headers,
        params=params,
        timeout=10
    )

    response.raise_for_status()
    data = response.json()

    # 🕵️ Кто внимательно изучает JSON,
    # сможет показать в карточке ещё одно полезное поле.
    movies = data.get("results", [])
    random.shuffle(movies)

    return movies[:count], data


# PRO: объяснение «Почему этот фильм подходит?».
# Строится только из выбранных фильтров и реальных полей JSON.
def explain_match(movie, mood, company, min_rating, year_from, runtime):
    reasons = []

    mood_genres = MOODS[mood]
    if company == "👨‍👩‍👧 С семьёй":
        mood_genres = "10751|16"
    wanted = {int(g) for g in mood_genres.split("|")}
    matched = [
        GENRE_NAMES[g]
        for g in movie.get("genre_ids", [])
        if g in wanted and g in GENRE_NAMES
    ]
    if matched:
        reasons.append(
            "жанр подходит под выбор: " + ", ".join(matched)
        )

    rating = movie.get("vote_average", 0)
    reasons.append(
        f"рейтинг {rating:.1f} — не ниже выбранного {min_rating:.1f}"
    )

    year = (movie.get("release_date") or "")[:4]
    if year:
        reasons.append(f"вышел в {year} году — не раньше {year_from}")

    if runtime != "Любая":
        reasons.append(f"длительность: {runtime.split(' ', 1)[1].lower()}")

    if company == "👨‍👩‍👧 С семьёй":
        reasons.append("подходит для семейного просмотра")

    votes = movie.get("vote_count", 0)
    if votes >= 1000:
        reasons.append(f"рейтинг надёжный — {votes} оценок")

    return reasons


st.set_page_config(
    page_title="MovieMatch",
    page_icon="🎬",
    layout="wide"
)

st.title("🎬 MovieMatch")
st.write("Выбери настроение — получи фильмы из реального API.")

mood = st.selectbox(
    "Какое настроение?",
    list(MOODS.keys())
)

company = st.radio(
    "С кем смотрим?",
    [
        "👤 Один / одна",
        "❤️ Вдвоём",
        "👨‍👩‍👧 С семьёй",
        "🎉 С друзьями"
    ],
    horizontal=True
)

min_rating = st.slider(
    "Минимальный рейтинг",
    min_value=5.0,
    max_value=9.0,
    value=7.0,
    step=0.1
)

year_from = st.number_input(
    "Фильмы не старше года",
    min_value=1980,
    max_value=2026,
    value=2010,
    step=1
)

# PRO: выбор длительности фильма.
runtime = st.radio(
    "Сколько есть времени?",
    list(RUNTIMES.keys()),
    horizontal=True
)

# Моё изменение 3: пользователь сам выбирает количество фильмов (от 3 до 6).
movies_count = st.slider(
    "Сколько фильмов показать?",
    min_value=3,
    max_value=6,
    value=3,
    step=1
)

if st.button("🎬 Подобрать фильмы", type="primary"):
    try:
        movies, raw_data = get_movies(
            mood,
            company,
            min_rating,
            int(year_from),
            movies_count,
            runtime
        )

        if not movies:
            st.warning(
                "Ничего не найдено. "
                "Попробуй снизить рейтинг или изменить фильтры."
            )
        else:
            columns = st.columns(len(movies))

            for column, movie in zip(columns, movies):
                with column:
                    poster_path = movie.get("poster_path")

                    if poster_path:
                        st.image(
                            POSTER_BASE + poster_path,
                            width=250
                        )

                    st.subheader(movie.get("title", "Без названия"))

                    release_date = movie.get(
                        "release_date",
                        "дата неизвестна"
                    )

                    st.write(
                        f"⭐ {movie.get('vote_average', 0):.1f} "
                        f"· {release_date[:4]}"
                    )

                    # Моё изменение 2: ещё одно поле из JSON —
                    # vote_count (сколько людей поставили оценку).
                    st.caption(
                        f"🗳 Оценок: {movie.get('vote_count', 0)}"
                    )

                    overview = movie.get("overview")
                    st.write(
                        overview
                        if overview
                        else "Описание отсутствует."
                    )

                    # PRO: почему этот фильм подходит.
                    with st.expander("💡 Почему этот фильм подходит?"):
                        for reason in explain_match(
                            movie, mood, company,
                            min_rating, int(year_from), runtime
                        ):
                            st.write("• " + reason)

                    # PRO: ссылка на страницу фильма на TMDB.
                    movie_id = movie.get("id")
                    if movie_id:
                        st.link_button(
                            "🔗 Страница фильма на TMDB",
                            MOVIE_PAGE + str(movie_id)
                        )

            with st.expander("🔍 Посмотреть сырой ответ API"):
                st.json(raw_data["results"][:len(movies)])

    except requests.exceptions.HTTPError as error:
        status = error.response.status_code

        if status == 401:
            st.error(
                "Ошибка 401. Проверь TMDB_TOKEN."
            )
        elif status == 429:
            st.error(
                "Ошибка 429. Слишком много запросов. "
                "Попробуй позже."
            )
        else:
            st.error(
                f"API вернул ошибку: {status}"
            )

    except requests.exceptions.RequestException:
        st.error(
            "Не удалось подключиться к API. "
            "Проверь интернет и попробуй ещё раз."
        )

    except Exception as error:
        st.error(f"Ошибка: {error}")

st.divider()
st.caption(
    "This product uses the TMDB API "
    "but is not endorsed or certified by TMDB."
)
