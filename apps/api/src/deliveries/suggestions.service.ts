import { Injectable } from '@nestjs/common';
import { distanceToRoute, type CollectorSuggestion, type SuggestCollectorsQuery } from '@tea/shared';
import { assertFactory, type Actor } from '../auth/actor.ts';
import { fromGeoJson } from '../database/geo-json.ts';
import { FactoriesService } from '../factories/factories.service.ts';
import { PeopleService } from '../people/people.service.ts';
import { DeliveriesService } from './deliveries.service.ts';

@Injectable()
export class SuggestionsService {
  constructor(
    private readonly people: PeopleService,
    private readonly factories: FactoriesService,
    private readonly deliveries: DeliveriesService,
  ) {}

  /** Collectors who pass near a place and still have room, nearest first. */
  async suggest(actor: Actor, { factoryId, lat, lng }: SuggestCollectorsQuery): Promise<CollectorSuggestion[]> {
    assertFactory(actor, factoryId);
    const { suggestWithinMetres } = (await this.factories.get(factoryId)).settings!;
    const collectors = await this.people.activeCollectors(factoryId);
    const averages = await this.deliveries.averageDailyGrams(collectors.map(({ user }) => user._id));
    const spare = (s: CollectorSuggestion) => s.capacityGrams - s.averageDailyGrams;

    return collectors
      .map(({ user, collector }) => ({
        id: user._id.toHexString(),
        name: user.name,
        vehicleNumber: collector.vehicle!.number,
        distanceMetres: Math.round(
          distanceToRoute({ lat, lng }, collector.route.map((stop) => fromGeoJson(stop.location))),
        ),
        averageDailyGrams: averages.get(user._id.toHexString()) ?? 0,
        capacityGrams: collector.vehicle!.capacityGrams,
      }))
      .filter((s) => s.distanceMetres <= suggestWithinMetres && spare(s) > 0)
      .sort((a, b) => a.distanceMetres - b.distanceMetres || spare(b) - spare(a));
  }
}
