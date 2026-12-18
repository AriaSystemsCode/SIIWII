using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.Web.Controllers
{
    // Progress is scoped to the authenticated user and tenant. Entries contain operational
    // messages only and expire shortly after the request finishes.
    internal static class OrderImportProgressStore
    {
        private static readonly object Gate = new object();
        private static readonly Dictionary<(int?, long, Guid), Entry> Entries =
            new Dictionary<(int?, long, Guid), Entry>();

        private sealed class Entry
        {
            public Stopwatch Timer { get; } = Stopwatch.StartNew();
            public DateTimeOffset CreatedAt { get; } = DateTimeOffset.UtcNow;
            public List<OrderImportProgressEventDto> Events { get; } = new List<OrderImportProgressEventDto>();
            public bool Completed { get; set; }
        }

        public static void Start(int? tenant, long user, Guid id)
        {
            lock (Gate)
            {
                foreach (var key in Entries.Where(pair => DateTimeOffset.UtcNow - pair.Value.CreatedAt > TimeSpan.FromMinutes(30))
                    .Select(pair => pair.Key).ToList())
                    Entries.Remove(key);
                Entries[(tenant, user, id)] = new Entry();
            }
        }

        public static void Add(int? tenant, long user, Guid id, string stage, string message)
        {
            lock (Gate)
            {
                if (!Entries.TryGetValue((tenant, user, id), out var entry)) return;
                if (entry.Events.Count >= 100) entry.Events.RemoveAt(0);
                entry.Events.Add(new OrderImportProgressEventDto
                {
                    Stage = stage, Message = message, ElapsedSeconds = entry.Timer.Elapsed.TotalSeconds
                });
            }
        }

        public static void Complete(int? tenant, long user, Guid id)
        {
            lock (Gate)
            {
                if (!Entries.TryGetValue((tenant, user, id), out var entry)) return;
                entry.Completed = true;
                entry.Timer.Stop();
            }
        }

        public static OrderImportProgressDto Get(int? tenant, long user, Guid id)
        {
            lock (Gate)
            {
                if (!Entries.TryGetValue((tenant, user, id), out var entry)) return null;
                var elapsed = entry.Timer.Elapsed.TotalSeconds;
                return new OrderImportProgressDto
                {
                    Events = entry.Events.ToList(), ElapsedSeconds = elapsed, Completed = entry.Completed,
                    SecondsSinceLastEvent = entry.Events.Count == 0 ? elapsed : elapsed - entry.Events.Last().ElapsedSeconds
                };
            }
        }
    }
}
