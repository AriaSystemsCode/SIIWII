import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CatalogueDesignerComponent } from './catalogue-designer.component';

describe('CatalogueDesignerComponent', () => {
  let component: CatalogueDesignerComponent;
  let fixture: ComponentFixture<CatalogueDesignerComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CatalogueDesignerComponent]
    });
    fixture = TestBed.createComponent(CatalogueDesignerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
